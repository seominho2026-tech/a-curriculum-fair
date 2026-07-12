import { initializeApp } from "firebase/app";
import { 
  getAuth, 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  User 
} from "firebase/auth";
import firebaseConfig from "../../firebase-applet-config.json";
import { WorksheetData } from "../types";

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

const provider = new GoogleAuthProvider();
provider.addScope("https://www.googleapis.com/auth/spreadsheets");
provider.addScope("https://www.googleapis.com/auth/drive.file");

let isSigningIn = false;
let cachedAccessToken: string | null = null;

// Initialize auth state listener
export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        // Clear cached token if not signing in
        cachedAccessToken = null;
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure();
    }
  });
};

// Google Sign-In
export const googleSignIn = async (): Promise<{ user: User; accessToken: string } | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error("Google 계정에서 인증 토큰을 가져오지 못했습니다.");
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error: any) {
    console.error("Sign in error:", error);
    throw error;
  } finally {
    isSigningIn = false;
  }
};

// Logout
export const googleSignOut = async () => {
  await auth.signOut();
  cachedAccessToken = null;
};

// Get current cached access token
export const getAccessToken = (): string | null => {
  return cachedAccessToken;
};

const SPREADSHEET_ID = "18fymaJIaz4w0Ky-WluWE9oAHGqvZdvthbeXiM5Nel70";
const SHEET_NAME = "시트1";

/**
 * Checks if the sheet is empty or lacks headers. If so, writes the header row.
 */
async function ensureHeaders(accessToken: string) {
  try {
    const checkUrl = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(SHEET_NAME)}!A1:A1`;
    const checkRes = await fetch(checkUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    
    if (checkRes.ok) {
      const data = await checkRes.json();
      if (data.values && data.values.length > 0) {
        // Headers already exist
        return;
      }
    }

    // Write headers if sheet is empty or A1 is null
    const headers = [
      "학번", "이름", "흥미계열", "희망학과", "진로희망", "퀴즈점수", "전공과목", 
      "선배팁", "선생님상담", "모의신청", "상담예약", "체크_교사", "체크_학과", 
      "체크_내신", "체크_이수", "최종신청", "공동교육", "기록일시"
    ];

    const writeUrl = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(SHEET_NAME)}!A1?valueInputOption=USER_ENTERED`;
    await fetch(writeUrl, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        range: `${SHEET_NAME}!A1`,
        majorDimension: "ROWS",
        values: [headers]
      })
    });
  } catch (err) {
    console.error("Error ensuring headers:", err);
  }
}

/**
 * Saves or updates worksheet data in the Google Sheet.
 * If a row with the matching studentId already exists, it updates that row.
 * Otherwise, it appends a new row.
 */
export const saveToGoogleSheets = async (data: WorksheetData, token: string): Promise<boolean> => {
  try {
    if (!data.studentId) {
      throw new Error("학번이 입력되지 않았습니다. 시작 단계에서 학번을 먼저 입력해 주세요.");
    }

    await ensureHeaders(token);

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

    // Fetch existing records to check for duplicates by student ID
    const getUrl = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(SHEET_NAME)}!A:A`;
    const getResponse = await fetch(getUrl, {
      headers: { Authorization: `Bearer ${token}` }
    });

    let foundRowIndex = -1;
    if (getResponse.ok) {
      const result = await getResponse.json();
      const colAValues = result.values || [];
      // Find row index (0-based) matching studentId
      foundRowIndex = colAValues.findIndex((row: any) => row[0] === data.studentId);
    }

    if (foundRowIndex !== -1) {
      // Row exists -> Update existing row (foundRowIndex is 0-based index, row number is index + 1)
      const rowNum = foundRowIndex + 1;
      const updateUrl = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(SHEET_NAME)}!A${rowNum}:R${rowNum}?valueInputOption=USER_ENTERED`;
      
      const response = await fetch(updateUrl, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          range: `${SHEET_NAME}!A${rowNum}:R${rowNum}`,
          majorDimension: "ROWS",
          values: [rowValues]
        })
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`구글 시트 업데이트 실패: ${response.statusText} (${errText})`);
      }
    } else {
      // Row doesn't exist -> Append new row
      const appendUrl = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(SHEET_NAME)}:append?valueInputOption=USER_ENTERED`;
      
      const response = await fetch(appendUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          range: SHEET_NAME,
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
  } catch (error) {
    console.error("Error saving to Google Sheets:", error);
    throw error;
  }
};
