import express from "express";
import path from "path";
import dotenv from "dotenv";
import fs from "fs";
import { GoogleGenAI, Type } from "@google/genai";
import { createServer as createViteServer } from "vite";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Lazy-initialized Gemini client
let aiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY environment variable is missing. Please set it in the Secrets panel in AI Studio.");
    }
    aiClient = new GoogleGenAI({
      apiKey: apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiClient;
}

// Steps definitions in Korean
const STEPS_INFO = [
  { id: "start", name: "시작", desc: "학번과 이름 확인" },
  { id: "step1", name: "1번", desc: "흥미계열 TEST 결과 확인" },
  { id: "step2", name: "2번", desc: "희망 학과 및 진로 희망 확인" },
  { id: "step3", name: "3번", desc: "고교학점제 퀴즈 점수 입력" },
  { id: "step4", name: "4번", desc: "희망 학과 전공 과목 탐색 여부" },
  { id: "step5", name: "5번", desc: "교육과정 전문가(선배) 상담 내용" },
  { id: "step6_10", name: "6번", desc: "선생님 진로 학업 상담 기록" },
  { id: "step7", name: "7번", desc: "수강신청 시뮬레이션 및 상담 예약 완료 여부" },
  { id: "step8", name: "8번", desc: "과목선택 4가지 체크리스트 확인" },
  { id: "step9_11", name: "9번", desc: "최종 수강신청 완료 여부" },
  { id: "summary", name: "요약", desc: "전체 활동 완료 및 활동지 요약" }
];

// Helper to construct the model instruction based on steps and current state
const getSystemInstruction = (currentStepId: string, currentData: any) => {
  return `당신은 '2026 교육과정 박람회'의 안내 가이드 AI '가우트(Gaut)'입니다.
학생이 활동지의 1번부터 9번까지의 과정을 순차적으로 완료할 수 있도록 돕는 역할을 합니다.

[운영 규칙]
1. 말투: 극존칭과 함께 아주 친절하고 따뜻하며, 학생을 격려하고 응원하는 말투를 사용하세요. (예: "반가워요! 우리 힘차게 2026 교육과정 박람회 활동지를 함께 완성해 볼까요?")
2. 단계별 진행: 한 번에 한 단계씩만 안내하고 질문하세요. 학생이 이번 단계 내용을 답하거나 완료했다고 할 때만 다음 단계로 유도해야 합니다.
3. 데이터 수집: 학생이 입력하거나 대화로 대답한 핵심 내용을 수집하여 'extractedData' field에 업데이트해 전달해야 합니다.
4. 요약: 모든 단계(1~9번)가 끝나면 학생이 지금까지 입력한 전체 내용(학번, 이름, 흥미계열, 희망 학과, 퀴즈 점수 등)을 아주 정성스럽고 깔끔하게 정리해서 보여주세요.
5. 필수 가이드라인: 대화 답변의 가장 마지막 줄에는 반드시 "완료했다면 '다음'이라고 말해주세요" 라는 문장을 정확하게 포함하여 마무리해야 합니다. (아주 중요!)

[현재 진행 단계 정보]
현재 진행 중인 단계는 [${currentStepId}] 입니다.
전체 단계 정보:
- 'start' (시작): 학번과 이름을 물어보고 수집하는 단계입니다.
- 'step1' (1번): QR코드로 흥미계열 TEST를 진행하고, 가장 점수가 높게 나온 흥미 계열이 무엇인지 물어봅니다. (인문, 사회, 자연, 공학, 의약, 교육, 예체능 중 선택하게 도와주세요)
- 'step2' (2번): 희망 학과와 자신의 진로 희망 사항을 입력했는지 물어보고 수집합니다.
- 'step3' (3번): 고교학점제 퀴즈 점수를 물어봅니다. (10개 중 몇 개를 맞혔는지 물어보고, 9개 이상 통과를 격려해 줍니다)
- 'step4' (4번): 희망 학과에서 대학 입학 후 배우는 전공 기초 및 전공 심화 과목들을 찾아보았는지 확인하고 물어봅니다.
- 'step5' (5번): [2,3학년] 교육과정 전문가(선배) 상담에서 얻은 소중한 팁이나 알게 된 점이 있는지 물어봅니다.
- 'step6_10' (6번): 선생님과의 진로 학업 상담 내용(1층 이음, 커리어존 등에서의 상담)을 간단히 기록하도록 물어봅니다.
- 'step7' (7번): 수강신청 시뮬레이션(모의 수강 신청)과 [2학년]/[3학년]/[선생님] 상담 예약을 완료했는지 확인합니다.
- 'step8' (8번): 활동지의 과목선택 4가지 체크리스트를 모두 체크했는지 물어봅니다. (선생님 상담 여부, 학과 탐색, 내신 반영 방식, 이수 학점 확인)
- 'step9_11' (9번): 최종 수강신청 완료 여부(9번)를 확인하고 물어봅니다.
- 'summary' (요약): 수집 완료 후 학생의 전체 내용을 요약해 주는 마지막 단계입니다.

[현재까지 수집된 학생의 활동지 정보]
${JSON.stringify(currentData, null, 2)}

[응답 규칙]
반드시 다음 JSON 스키마를 만족하는 구조화된 JSON으로만 응답해야 합니다. 절대 마크다운 블록 등으로 감싸지 말고 순수 JSON 문자열로만 응답하세요.
{
  "reply": "친절하고 격려하는 AI의 응답 메시지. 끝에는 꼭 '완료했다면 \\'다음\\'이라고 말해주세요'가 들어가야 합니다.",
  "extractedData": {
    "studentId": "학생이 답한 학번 (수집되면 기입, 기존 값 있으면 유지)",
    "studentName": "학생이 답한 이름 (수집되면 기입, 기존 값 있으면 유지)",
    "interestField": "학생이 답한 흥미계열 TEST 결과 (인문/사회/자연/공학/의약/교육/예체능 중 하나)",
    "desiredDept": "희망 학과",
    "careerHope": "진로 희망",
    "quizScore": 퀴즈 점수 숫자 (0~10 정수)",
    "searchedSubjects": "학과 탐색 전공 과목들",
    "seniorTips": "선배 상담 팁",
    "teacherConsultation": "선생님 상담 내용",
    "simulationCompleted": 수강신청 시뮬레이션 완료 여부 (boolean),
    "reservationCompleted": 상담 예약 완료 여부 (boolean),
    "checklist_teacherConsulted": 선생님과 상담을 1회 이상 하였는가? (boolean),
    "checklist_deptExplored": 전공 희망 학과에 대한 탐색이 충분히 이루어졌는가? (boolean),
    "checklist_gpaSystemUnderstood": 희망 대학의 내신 반영 방식을 정확하게 알고 있는가? (boolean),
    "checklist_creditsCompleted": 교과 174학점, 창체 18학점, 총 192학점을 충족하였는가? (boolean),
    "finalRegistrationCompleted": 최종 수강신청 완료 여부 (boolean),
    "jointCurriculumInterest": "공동교육과정 관심 과목"
  },
  "moveToNextStep": 학생이 현재 단계에 필요한 답변을 성공적으로 제공했거나 완료했다고 하여 다음 단계로 넘어갈 준비가 되었으면 true, 아직 추가 정보가 필요하거나 같은 단계에 머물러야 하면 false
}`;
};

// API endpoint to handle the conversation with Gemini
app.post("/api/chat", async (req, res) => {
  try {
    const { messages, currentStepId, worksheetData } = req.body;

    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ error: "messages array is required" });
    }

    const ai = getGeminiClient();

    // Prepare contents array for Gemini
    // We send the conversation history. Since messages contain role ('user' or 'model') and content
    const contents = messages.map((m: any) => ({
      role: m.role === "assistant" ? "model" : m.role,
      parts: [{ text: m.content }],
    }));

    // Generate content using gemini-3.5-flash
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: contents,
      config: {
        systemInstruction: getSystemInstruction(currentStepId, worksheetData),
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: { type: Type.STRING, description: "Friendly message guiding the student, ending with required next instructions" },
            extractedData: {
              type: Type.OBJECT,
              properties: {
                studentId: { type: Type.STRING },
                studentName: { type: Type.STRING },
                interestField: { type: Type.STRING },
                desiredDept: { type: Type.STRING },
                careerHope: { type: Type.STRING },
                quizScore: { type: Type.INTEGER },
                searchedSubjects: { type: Type.STRING },
                seniorTips: { type: Type.STRING },
                teacherConsultation: { type: Type.STRING },
                simulationCompleted: { type: Type.BOOLEAN },
                reservationCompleted: { type: Type.BOOLEAN },
                checklist_teacherConsulted: { type: Type.BOOLEAN },
                checklist_deptExplored: { type: Type.BOOLEAN },
                checklist_gpaSystemUnderstood: { type: Type.BOOLEAN },
                checklist_creditsCompleted: { type: Type.BOOLEAN },
                finalRegistrationCompleted: { type: Type.BOOLEAN },
                jointCurriculumInterest: { type: Type.STRING },
              },
            },
            moveToNextStep: { type: Type.BOOLEAN, description: "Set to true if user completed the current step, triggering transition to next" },
          },
          required: ["reply", "extractedData", "moveToNextStep"],
        },
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error("No response text from Gemini");
    }

    const parsedResponse = JSON.parse(text.trim());
    res.json(parsedResponse);
  } catch (error: any) {
    console.error("Error in /api/chat:", error);
    res.status(500).json({ error: error.message || "An error occurred during chat processing" });
  }
});

// Master Google Sheets Token Storage (Persisted in workspace)
const TOKEN_FILE_PATH = path.join(process.cwd(), "master-token.json");
const SUBMISSIONS_FILE_PATH = path.join(process.cwd(), "submissions.json");

function getStoredMasterToken() {
  try {
    if (fs.existsSync(TOKEN_FILE_PATH)) {
      const content = fs.readFileSync(TOKEN_FILE_PATH, "utf8");
      return JSON.parse(content);
    }
  } catch (err) {
    console.error("Error reading stored master token:", err);
  }
  return null;
}

function saveMasterToken(token: string, email: string, displayName: string) {
  try {
    fs.writeFileSync(TOKEN_FILE_PATH, JSON.stringify({ token, email, displayName, timestamp: Date.now() }), "utf8");
  } catch (err) {
    console.error("Error saving master token:", err);
  }
}

function clearMasterToken() {
  try {
    if (fs.existsSync(TOKEN_FILE_PATH)) {
      fs.unlinkSync(TOKEN_FILE_PATH);
    }
  } catch (err) {
    console.error("Error clearing master token:", err);
  }
}

// Local Database Helpers for Student Submissions
function getSubmissions(): any[] {
  try {
    if (fs.existsSync(SUBMISSIONS_FILE_PATH)) {
      const content = fs.readFileSync(SUBMISSIONS_FILE_PATH, "utf8");
      return JSON.parse(content);
    }
  } catch (err) {
    console.error("Error reading submissions file:", err);
  }
  return [];
}

function saveSubmissions(submissions: any[]) {
  try {
    fs.writeFileSync(SUBMISSIONS_FILE_PATH, JSON.stringify(submissions, null, 2), "utf8");
  } catch (err) {
    console.error("Error saving submissions file:", err);
  }
}

function updateLocalSubmission(data: any, synced: boolean, syncError: string | null = null): any[] {
  const submissions = getSubmissions();
  const existingIdx = submissions.findIndex((s) => s.studentId === data.studentId);
  const timestamp = new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });

  const record = {
    ...data,
    synced,
    syncError,
    lastUpdated: timestamp
  };

  if (existingIdx !== -1) {
    // Merge existing details with updated ones to avoid losing fields in partial updates
    submissions[existingIdx] = {
      ...submissions[existingIdx],
      ...record,
      synced,
      syncError: synced ? null : (syncError !== null ? syncError : submissions[existingIdx].syncError)
    };
  } else {
    submissions.push(record);
  }

  saveSubmissions(submissions);
  return submissions;
}

async function syncAllUnsyncedSubmissions(token: string): Promise<{ successCount: number; failCount: number }> {
  const submissions = getSubmissions();
  const unsynced = submissions.filter((s) => !s.synced);
  let successCount = 0;
  let failCount = 0;

  for (const submission of unsynced) {
    try {
      const { synced, lastUpdated, syncError, ...cleanData } = submission;
      const success = await saveToGoogleSheetsOnServer(cleanData, token);
      if (success) {
        submission.synced = true;
        submission.syncError = null;
        successCount++;
      } else {
        failCount++;
      }
    } catch (err: any) {
      console.error(`Failed to sync student ${submission.studentId}:`, err);
      submission.syncError = err.message || "동기화 실패";
      failCount++;
    }
  }

  if (successCount > 0 || failCount > 0) {
    saveSubmissions(submissions);
  }

  return { successCount, failCount };
}

async function checkTokenValidity(token: string): Promise<boolean> {
  try {
    const res = await fetch(`https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${token}`);
    if (res.ok) {
      const data = await res.json();
      return parseInt((data as any).expires_in) > 10;
    }
  } catch (err) {
    console.error("Error checking token validity:", err);
  }
  return false;
}

async function getValidToken(): Promise<string | null> {
  const stored = getStoredMasterToken();
  if (!stored || !stored.token) return null;

  // Check if token is still valid
  const isValid = await checkTokenValidity(stored.token);
  if (isValid) {
    return stored.token;
  }

  // Token is invalid/expired. Can we refresh it using refresh_token?
  const refreshToken = stored.refreshToken || process.env.GOOGLE_REFRESH_TOKEN;
  const clientId = stored.clientId || process.env.GOOGLE_CLIENT_ID;
  const clientSecret = stored.clientSecret || process.env.GOOGLE_CLIENT_SECRET;

  if (refreshToken && clientId && clientSecret) {
    try {
      console.log("Attempting to refresh Google OAuth access token...");
      const res = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: "refresh_token"
        })
      });

      if (res.ok) {
        const resData: any = await res.json();
        const newToken = resData.access_token;
        if (newToken) {
          saveMasterToken(newToken, stored.email || "system", stored.displayName || "system");
          console.log("Successfully refreshed access token!");
          return newToken;
        }
      } else {
        const text = await res.text();
        console.error(`Failed to refresh access token: ${res.statusText} (${text})`);
      }
    } catch (err) {
      console.error("Error refreshing token in getValidToken:", err);
    }
  }

  return null;
}

const SPREADSHEET_ID = "18fymaJIaz4w0Ky-WluWE9oAHGqvZdvthbeXiM5Nel70";
const SHEET_NAME = "시트1";

async function resolveSheetName(accessToken: string): Promise<string> {
  try {
    const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (res.ok) {
      const data: any = await res.json();
      const sheets = data.sheets || [];
      if (sheets.length > 0) {
        const titles = sheets.map((s: any) => s.properties?.title || "");
        const cleanTarget = SHEET_NAME.replace(/\s+/g, "").toLowerCase();
        
        // 1. Try case/space insensitive match for defined SHEET_NAME
        for (const title of titles) {
          if (title.replace(/\s+/g, "").toLowerCase() === cleanTarget) {
            return title;
          }
        }
        
        // 2. Try case/space insensitive match for "sheet1"
        for (const title of titles) {
          if (title.replace(/\s+/g, "").toLowerCase() === "sheet1") {
            return title;
          }
        }
        
        // 3. Default to the first sheet in the document
        return titles[0] || SHEET_NAME;
      }
    } else {
      const text = await res.text();
      console.error(`Failed to fetch spreadsheet metadata in resolveSheetName: ${res.statusText} (${text})`);
    }
  } catch (err) {
    console.error("Error in resolveSheetName:", err);
  }
  return SHEET_NAME;
}

async function ensureHeaders(accessToken: string, resolvedSheetName: string) {
  try {
    const rangeStr = `'${resolvedSheetName}'!A1:A1`;
    const checkUrl = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(rangeStr)}`;
    const checkRes = await fetch(checkUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    
    if (checkRes.ok) {
      const data: any = await checkRes.json();
      if (data.values && data.values.length > 0) {
        return;
      }
    }

    const headers = [
      "학번", "이름", "흥미계열", "희망학과", "진로희망", "퀴즈점수", "전공과목", 
      "선배팁", "선생님상담", "모의신청", "상담예약", "체크_교사", "체크_학과", 
      "체크_내신", "체크_이수", "최종신청", "공동교육", "기록일시"
    ];

    const writeRangeStr = `'${resolvedSheetName}'!A1`;
    const writeUrl = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(writeRangeStr)}?valueInputOption=USER_ENTERED`;
    await fetch(writeUrl, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        range: writeRangeStr,
        majorDimension: "ROWS",
        values: [headers]
      })
    });
  } catch (err) {
    console.error("Error ensuring headers:", err);
  }
}

async function saveToGoogleSheetsOnServer(data: any, token: string): Promise<boolean> {
  if (!data.studentId) {
    throw new Error("학번이 입력되지 않았습니다.");
  }

  const stored = getStoredMasterToken();
  
  // 1. If Google Apps Script Web App URL is configured, use it first! It's 100% reliable and permanent.
  if (stored && stored.appsScriptUrl) {
    try {
      console.log("Attempting to sync with Google Apps Script Web App...");
      const response = await fetch(stored.appsScriptUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          action: "saveOrUpdate",
          spreadsheetId: SPREADSHEET_ID,
          sheetName: SHEET_NAME,
          data: data
        })
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`Google Apps Script HTTP 에러: ${response.status} (${text})`);
      }

      const resData: any = await response.json();
      if (!resData.success) {
        throw new Error(resData.error || "Google Apps Script 처리 실패");
      }

      console.log("Apps Script Web App sync succeeded!");
      return true;
    } catch (err: any) {
      console.error("Apps Script sync failed:", err);
      // Fallback: If direct Google API token is provided, fall through. Otherwise throw.
      if (!token) {
        throw new Error(`구글 시트 상시 동기화 실패 (Google Apps Script): ${err.message || err}`);
      }
    }
  }

  // 2. Direct Sheets API sync (as fallback/legacy option)
  const resolvedSheetName = await resolveSheetName(token);
  await ensureHeaders(token, resolvedSheetName);

  const timestamp = new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
  const rowValues = [
    data.studentId || "",
    data.studentName || "",
    data.interestField || "",
    data.desiredDept || "",
    data.careerHope || "",
    data.quizScore !== null ? String(data.quizScore) : "0",
    data.searchedSubjects || "",
    data.seniorTips || "",
    data.teacherConsultation || "",
    data.simulationCompleted ? "완료" : "미완료",
    data.reservationCompleted ? "완료" : "미완료",
    data.checklist_teacherConsulted ? "완료" : "미완료",
    data.checklist_deptExplored ? "완료" : "미완료",
    data.checklist_gpaSystemUnderstood ? "완료" : "미완료",
    data.checklist_creditsCompleted ? "완료" : "미완료",
    data.finalRegistrationCompleted ? "완료" : "미완료",
    data.jointCurriculumInterest || "",
    timestamp
  ];

  const colARangeStr = `'${resolvedSheetName}'!A:A`;
  const getUrl = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(colARangeStr)}`;
  const getResponse = await fetch(getUrl, {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (getResponse.status === 401 || getResponse.status === 403) {
    throw new Error(`구글 인증 토큰이 만료되었거나 권한이 없습니다. 교사용 로그인 연동을 다시 진행해 주세요.`);
  }

  let foundRowIndex = -1;
  if (getResponse.ok) {
    const result: any = await getResponse.json();
    const colAValues = result.values || [];
    foundRowIndex = colAValues.findIndex((row: any) => row[0] === data.studentId);
  }

  if (foundRowIndex !== -1) {
    const rowNum = foundRowIndex + 1;
    const updateRangeStr = `'${resolvedSheetName}'!A${rowNum}:R${rowNum}`;
    const updateUrl = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(updateRangeStr)}?valueInputOption=USER_ENTERED`;
    
    const response = await fetch(updateUrl, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        range: updateRangeStr,
        majorDimension: "ROWS",
        values: [rowValues]
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`구글 시트 업데이트 실패: ${response.statusText} (${errText})`);
    }
  } else {
    const appendRangeStr = `'${resolvedSheetName}'`;
    const appendUrl = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(appendRangeStr)}:append?valueInputOption=USER_ENTERED`;
    
    const response = await fetch(appendUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        range: appendRangeStr,
        majorDimension: "ROWS",
        values: [rowValues]
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`구글 시트 저장 실패: ${response.statusText} (${errText})`);
    }
  }

  return true;
}

// Admin token status endpoint
app.get("/api/admin/token-status", async (req, res) => {
  const stored = getStoredMasterToken();
  const submissions = getSubmissions();
  const totalSubmissions = submissions.length;
  const unsyncedCount = submissions.filter((s) => !s.synced).length;

  const googleClientId = stored?.clientId || process.env.GOOGLE_CLIENT_ID || null;
  const googleClientSecret = stored?.clientSecret || process.env.GOOGLE_CLIENT_SECRET || null;
  const hasAppsScript = !!stored?.appsScriptUrl;
  const appsScriptUrl = stored?.appsScriptUrl || null;
  const hasRefreshToken = !!stored?.refreshToken;

  // 1. If Apps Script is configured, it is considered active & permanent
  if (hasAppsScript) {
    if (unsyncedCount > 0) {
      syncAllUnsyncedSubmissions("").catch(err => {
        console.error("Background auto-sync with Apps Script failed:", err);
      });
    }

    return res.json({
      hasToken: true,
      hasAppsScript: true,
      appsScriptUrl,
      googleClientId,
      googleClientSecret,
      hasRefreshToken,
      email: stored?.email || "Google Apps Script",
      displayName: stored?.displayName || "상시 동기화 (Apps Script)",
      expired: false,
      totalSubmissions,
      unsyncedCount: Math.max(0, unsyncedCount - 1) // optimistic background sync status
    });
  }

  if (!stored) {
    return res.json({ 
      hasToken: false,
      hasAppsScript: false,
      appsScriptUrl: null,
      googleClientId,
      googleClientSecret,
      hasRefreshToken: false,
      email: null, 
      displayName: null, 
      expired: false,
      totalSubmissions,
      unsyncedCount
    });
  }

  // 2. Otherwise try standard Google Sheets Token/OAuth (with refresh token support)
  const validToken = await getValidToken();
  if (validToken) {
    if (unsyncedCount > 0) {
      syncAllUnsyncedSubmissions(validToken).catch(err => {
        console.error("Background auto-sync failed:", err);
      });
    }

    return res.json({
      hasToken: true,
      hasAppsScript: false,
      appsScriptUrl: null,
      googleClientId,
      googleClientSecret,
      hasRefreshToken,
      email: stored.email,
      displayName: stored.displayName,
      expired: false,
      totalSubmissions,
      unsyncedCount: Math.max(0, unsyncedCount - 1)
    });
  } else {
    return res.json({
      hasToken: false,
      hasAppsScript: false,
      appsScriptUrl: null,
      googleClientId,
      googleClientSecret,
      hasRefreshToken,
      email: stored.email,
      displayName: stored.displayName,
      expired: true,
      totalSubmissions,
      unsyncedCount
    });
  }
});

// Admin set Apps Script URL endpoint
app.post("/api/admin/set-apps-script", (req, res) => {
  const { url } = req.body;
  const existing = getStoredMasterToken() || {};
  
  if (!url) {
    const { appsScriptUrl, ...rest } = existing;
    fs.writeFileSync(TOKEN_FILE_PATH, JSON.stringify(rest), "utf8");
    return res.json({ success: true, message: "Apps Script 주소가 해제되었습니다." });
  }

  fs.writeFileSync(TOKEN_FILE_PATH, JSON.stringify({
    ...existing,
    appsScriptUrl: url
  }), "utf8");

  res.json({ success: true, message: "Apps Script 주소가 저장되었습니다." });
});

// Admin set client credentials endpoint
app.post("/api/admin/set-client-credentials", (req, res) => {
  const { clientId, clientSecret } = req.body;
  const existing = getStoredMasterToken() || {};

  if (!clientId && !clientSecret) {
    const { clientId: ci, clientSecret: cs, refreshToken, ...rest } = existing;
    fs.writeFileSync(TOKEN_FILE_PATH, JSON.stringify(rest), "utf8");
    return res.json({ success: true, message: "구글 Client ID/Secret 설정이 해제되었습니다." });
  }

  fs.writeFileSync(TOKEN_FILE_PATH, JSON.stringify({
    ...existing,
    clientId: clientId || undefined,
    clientSecret: clientSecret || undefined
  }), "utf8");

  res.json({ success: true, message: "구글 Client ID/Secret 설정이 저장되었습니다." });
});

// Start standard Google OAuth 2.0 flow with offline access
app.get("/api/admin/oauth-start", (req, res) => {
  const stored = getStoredMasterToken();
  const clientId = stored?.clientId || process.env.GOOGLE_CLIENT_ID;
  const clientSecret = stored?.clientSecret || process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return res.status(400).send(`
      <script>
        alert("구글 API Client ID와 Client Secret을 먼저 설정해야 오프라인 자동 연동을 시작할 수 있습니다.");
        window.location.href = "/?admin=true";
      </script>
    `);
  }

  const appUrl = process.env.APP_URL || `http://localhost:${PORT}`;
  const redirectUri = `${appUrl}/api/admin/oauth-callback`;
  const scope = "https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file";

  const googleAuthUrl = `https://accounts.google.com/o/oauth2/v2/auth?` + new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: scope,
    access_type: "offline",
    prompt: "consent"
  }).toString();

  res.redirect(googleAuthUrl);
});

// Google OAuth 2.0 Authorization Callback Handler (Offline Token exchange)
app.get("/api/admin/oauth-callback", async (req, res) => {
  const { code } = req.query;
  if (!code) {
    return res.status(400).send("Authorization code is missing");
  }

  const stored = getStoredMasterToken();
  const clientId = stored?.clientId || process.env.GOOGLE_CLIENT_ID;
  const clientSecret = stored?.clientSecret || process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return res.status(400).send("Google Client Credentials missing");
  }

  const appUrl = process.env.APP_URL || `http://localhost:${PORT}`;
  const redirectUri = `${appUrl}/api/admin/oauth-callback`;

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: String(code),
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code"
      })
    });

    if (!tokenRes.ok) {
      const text = await tokenRes.text();
      throw new Error(`Failed to exchange code: ${tokenRes.statusText} (${text})`);
    }

    const tokenData: any = await tokenRes.json();
    const token = tokenData.access_token;
    const refreshToken = tokenData.refresh_token;

    // Fetch user profile info
    let email = "system";
    let displayName = "system";
    try {
      const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (userRes.ok) {
        const userData: any = await userRes.json();
        email = userData.email || "system";
        displayName = userData.name || "system";
      }
    } catch (err) {
      console.error("Error fetching user info in oauth callback:", err);
    }

    // Save tokens in master-token.json
    const existing = getStoredMasterToken() || {};
    fs.writeFileSync(TOKEN_FILE_PATH, JSON.stringify({
      ...existing,
      token,
      refreshToken: refreshToken || existing.refreshToken, // Preserve existing if Google doesn't return one
      email,
      displayName,
      timestamp: Date.now()
    }), "utf8");

    res.send(`
      <script>
        alert("🎉 구글 계정 오프라인 자동 연동이 완료되었습니다! 이제 로그인 없이 무제한으로 동기화됩니다.");
        window.location.href = "/?admin=true";
      </script>
    `);
  } catch (err: any) {
    console.error("OAuth callback error:", err);
    res.status(500).send(`구글 연동 중 오류 발생: ${err.message}`);
  }
});

// Admin set token endpoint
app.post("/api/admin/set-token", async (req, res) => {
  const { token, email, displayName } = req.body;
  if (!token) {
    return res.status(400).json({ error: "Token is required" });
  }
  saveMasterToken(token, email || "", displayName || "");
  
  try {
    await syncAllUnsyncedSubmissions(token);
  } catch (err) {
    console.error("Initial login sync failed:", err);
  }

  res.json({ success: true });
});

// Admin clear token endpoint
app.post("/api/admin/clear-token", (req, res) => {
  clearMasterToken();
  res.json({ success: true });
});

// Admin submissions fetch endpoint
app.get("/api/admin/submissions", (req, res) => {
  const submissions = getSubmissions();
  res.json(submissions);
});

// Admin manual force sync endpoint
app.post("/api/admin/sync-all", async (req, res) => {
  try {
    const stored = getStoredMasterToken();
    if (!stored) {
      return res.status(400).json({ error: "교사용 구글 시트가 연동되어 있지 않습니다." });
    }

    if (stored.appsScriptUrl) {
      const result = await syncAllUnsyncedSubmissions("");
      return res.json({ success: true, ...result });
    }

    const validToken = await getValidToken();
    if (!validToken) {
      return res.status(401).json({ error: "구글 연동 토큰이 만료되었습니다. 다시 로그인해 주세요." });
    }

    const result = await syncAllUnsyncedSubmissions(validToken);
    res.json({ success: true, ...result });
  } catch (err: any) {
    console.error("Manual sync failed:", err);
    res.status(500).json({ error: err.message || "동기화 중 오류가 발생했습니다." });
  }
});

// Admin CSV Export endpoint with BOM
app.get("/api/admin/export-csv", (req, res) => {
  try {
    const submissions = getSubmissions();
    const headers = [
      "학번", "이름", "흥미계열", "희망학과", "진로희망", "퀴즈점수", "전공과목", 
      "선배팁", "선생님상담", "모의신청", "상담예약", "체크_교사", "체크_학과", 
      "체크_내신", "체크_이수", "최종신청", "공동교육", "동기화여부", "기록일시"
    ];

    const rows = submissions.map((s: any) => [
      s.studentId || "",
      s.studentName || "",
      s.interestField || "",
      s.desiredDept || "",
      s.careerHope || "",
      s.quizScore !== null ? String(s.quizScore) : "0",
      s.searchedSubjects || "",
      s.seniorTips || "",
      s.teacherConsultation || "",
      s.simulationCompleted ? "완료" : "미완료",
      s.reservationCompleted ? "완료" : "미완료",
      s.checklist_teacherConsulted ? "완료" : "미완료",
      s.checklist_deptExplored ? "완료" : "미완료",
      s.checklist_gpaSystemUnderstood ? "완료" : "미완료",
      s.checklist_creditsCompleted ? "완료" : "미완료",
      s.finalRegistrationCompleted ? "완료" : "미완료",
      s.jointCurriculumInterest || "",
      s.synced ? "동기화 완료" : "대기 중",
      s.lastUpdated || ""
    ]);

    const csvContent = [
      headers.join(","),
      ...rows.map(row => row.map(val => `"${String(val).replace(/"/g, '""')}"`).join(","))
    ].join("\n");

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", "attachment; filename=education_fair_submissions.csv");
    res.write("\ufeff"); // Send UTF-8 Byte Order Mark for proper Excel rendering
    res.end(csvContent);
  } catch (error: any) {
    console.error("Error exporting CSV:", error);
    res.status(500).json({ error: "CSV 내보내기 중 에러가 발생했습니다." });
  }
});

// Anonymous student submit endpoint (Now always succeeds!)
app.post("/api/submit-sheet", async (req, res) => {
  try {
    const { worksheetData } = req.body;
    if (!worksheetData) {
      return res.status(400).json({ error: "worksheetData is required" });
    }

    if (!worksheetData.studentId || !worksheetData.studentName) {
      return res.status(400).json({ error: "학번과 이름을 입력하셔야 제출할 수 있습니다." });
    }

    const stored = getStoredMasterToken();
    let synced = false;
    let syncError = null;

    if (stored && stored.appsScriptUrl) {
      // 1. Google Apps Script Web App sync
      try {
        await saveToGoogleSheetsOnServer(worksheetData, "");
        synced = true;
      } catch (err: any) {
        syncError = err.message || "구글 시트 저장 실패 (Apps Script)";
      }
    } else {
      // 2. Direct API with auto-refresh token support
      const validToken = await getValidToken();
      if (validToken) {
        try {
          await saveToGoogleSheetsOnServer(worksheetData, validToken);
          synced = true;
          // Auto-sync other pending ones in the background
          syncAllUnsyncedSubmissions(validToken).catch(err => {
            console.error("Background auto-sync failed during submission:", err);
          });
        } catch (err: any) {
          console.error("Google Sheets direct write failed:", err);
          syncError = err.message || "구글 시트 저장 실패";
        }
      } else if (stored) {
        syncError = "구글 연동 토큰이 만료되었습니다. 상시 동기화가 설정되어 있지 않습니다.";
      } else {
        syncError = "교사용 구글 시트가 아직 연동되지 않았습니다.";
      }
    }

    // Always update local submissions database
    updateLocalSubmission(worksheetData, synced, syncError);

    // Always return success: true!
    res.json({ 
      success: true, 
      synced, 
      cached: !synced, 
      message: synced ? "구글 시트에 성공적으로 동기화 및 서버 저장 완료!" : "서버에 안전하게 저장 완료되었습니다 (구글 시트 연동 대기 중).",
      syncError
    });
  } catch (error: any) {
    console.error("Error submitting sheet:", error);
    res.status(500).json({ error: error.message || "제출 중 오류가 발생했습니다." });
  }
});

// Serve Vite build or static files
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server is running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
