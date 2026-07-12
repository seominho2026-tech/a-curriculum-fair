import React, { useState, useEffect } from "react";
import { WorksheetData, Step, StepId } from "./types";
import WorksheetView from "./components/WorksheetView";
import { 
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  RefreshCw,
  GraduationCap
} from "lucide-react";
import { User } from "firebase/auth";
import { 
  initAuth, 
  googleSignIn, 
  googleSignOut 
} from "./lib/googleSheets";

const STEPS: Step[] = [
  { id: "start", name: "시작", desc: "학번과 이름 확인", number: "시작" },
  { id: "step1", name: "1번", desc: "흥미계열 TEST 결과", number: "1" },
  { id: "step2", name: "2번", desc: "희망 학과 및 진로 희망", number: "2" },
  { id: "step3", name: "3번", desc: "고교학점제 퀴즈 점수", number: "3" },
  { id: "step4", name: "4번", desc: "학과 전공 과목 탐색", number: "4" },
  { id: "step5", name: "5번", desc: "선배 상담 팁 수집", number: "5" },
  { id: "step6_10", name: "6번", desc: "선생님 진로 상담 기록", number: "6" },
  { id: "step7", name: "7번", desc: "모의신청 및 상담 예약", number: "7" },
  { id: "step8", name: "8번", desc: "과목선택 체크리스트", number: "8" },
  { id: "step9_11", name: "9번", desc: "최종 수강신청 완료", number: "9" }
];

const APPS_SCRIPT_CODE_SNIPPET = `function doPost(e) {
  try {
    var requestData = JSON.parse(e.postData.contents);
    var spreadsheetId = requestData.spreadsheetId || "18fymaJIaz4w0Ky-WluWE9oAHGqvZdvthbeXiM5Nel70";
    var sheetName = requestData.sheetName || "시트1";
    var data = requestData.data;
    
    var ss = SpreadsheetApp.openById(spreadsheetId);
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
    }
    
    // Ensure headers exist
    var lastRow = sheet.getLastRow();
    if (lastRow === 0) {
      var headers = [
        "학번", "이름", "흥미계열", "희망학과", "진로희망", "퀴즈점수", "전공과목", 
        "선배팁", "선생님상담", "모의신청", "상담예약", "체크_교사", "체크_학과", 
        "체크_내신", "체크_이수", "최종신청", "공동교육", "기록일시"
      ];
      sheet.appendRow(headers);
      lastRow = 1;
    }
    
    var timestamp = new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
    var rowValues = [
      data.studentId || "",
      data.studentName || "",
      data.interestField || "",
      data.desiredDept || "",
      data.careerHope || "",
      data.quizScore !== undefined && data.quizScore !== null ? String(data.quizScore) : "0",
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
    
    // Find matching student ID row
    var colAValues = sheet.getRange(1, 1, lastRow, 1).getValues();
    var foundRowIndex = -1;
    for (var i = 0; i < colAValues.length; i++) {
      if (String(colAValues[i][0]).trim() === String(data.studentId).trim()) {
        foundRowIndex = i + 1;
        break;
      }
    }
    
    if (foundRowIndex !== -1) {
      // Update existing row
      sheet.getRange(foundRowIndex, 1, 1, rowValues.length).setValues([rowValues]);
    } else {
      // Append new row
      sheet.appendRow(rowValues);
    }
    
    return ContentService.createTextOutput(JSON.stringify({ success: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({ success: false, error: error.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`;

const INITIAL_WORKSHEET_DATA: WorksheetData = {
  studentId: "",
  studentName: "",
  interestField: "",
  desiredDept: "",
  careerHope: "",
  quizScore: null,
  searchedSubjects: "",
  seniorTips: "",
  teacherConsultation: "",
  simulationCompleted: false,
  reservationCompleted: false,
  checklist_teacherConsulted: false,
  checklist_deptExplored: false,
  checklist_gpaSystemUnderstood: false,
  checklist_creditsCompleted: false,
  finalRegistrationCompleted: false,
  jointCurriculumInterest: ""
};

export default function App() {
  const [worksheetData, setWorksheetData] = useState<WorksheetData>(() => {
    const saved = localStorage.getItem("fair_worksheet_data");
    return saved ? JSON.parse(saved) : INITIAL_WORKSHEET_DATA;
  });

  const [currentStepIndex, setCurrentStepIndex] = useState<number>(() => {
    const saved = localStorage.getItem("fair_current_step_index");
    if (saved) {
      const idx = parseInt(saved);
      if (idx >= 0 && idx < STEPS.length) {
        return idx;
      }
    }
    return 0;
  });

  // Google Sheets integration state (Teacher/Admin Status)
  const [syncStatus, setSyncStatus] = useState<{
    hasToken: boolean;
    hasAppsScript?: boolean;
    appsScriptUrl?: string | null;
    googleClientId?: string | null;
    googleClientSecret?: string | null;
    hasRefreshToken?: boolean;
    email: string | null;
    displayName: string | null;
    expired: boolean;
    totalSubmissions?: number;
    unsyncedCount?: number;
  }>({
    hasToken: false,
    hasAppsScript: false,
    appsScriptUrl: null,
    googleClientId: null,
    googleClientSecret: null,
    hasRefreshToken: false,
    email: null,
    displayName: null,
    expired: false,
    totalSubmissions: 0,
    unsyncedCount: 0,
  });
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [submissionsList, setSubmissionsList] = useState<any[]>([]);
  const [isSyncingAll, setIsSyncingAll] = useState(false);

  // Advanced Permanent Sync Input Fields
  const [appsScriptUrlInput, setAppsScriptUrlInput] = useState("");
  const [googleClientIdInput, setGoogleClientIdInput] = useState("");
  const [googleClientSecretInput, setGoogleClientSecretInput] = useState("");
  const [showScriptInstructions, setShowScriptInstructions] = useState(false);
  const [showOAuthSettings, setShowOAuthSettings] = useState(false);

  useEffect(() => {
    setIsAdmin(new URLSearchParams(window.location.search).has("admin"));
  }, []);

  const fetchSyncStatus = async () => {
    try {
      const res = await fetch("/api/admin/token-status");
      if (res.ok) {
        const data = await res.json();
        setSyncStatus(data);
      }
    } catch (err) {
      console.error("Error fetching sync status:", err);
    }
  };

  const fetchSubmissionsList = async () => {
    try {
      const res = await fetch("/api/admin/submissions");
      if (res.ok) {
        const data = await res.json();
        setSubmissionsList(data);
      }
    } catch (err) {
      console.error("Error fetching submissions list:", err);
    }
  };

  useEffect(() => {
    fetchSyncStatus();
    // Periodically refresh the token validity check
    const interval = setInterval(fetchSyncStatus, 60000); // every 1 min
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (isAdmin) {
      fetchSubmissionsList();
    }
  }, [isAdmin, syncStatus]);

  // Sync inputs with state fetched from server
  useEffect(() => {
    if (syncStatus.appsScriptUrl) {
      setAppsScriptUrlInput(syncStatus.appsScriptUrl);
    }
    if (syncStatus.googleClientId) {
      setGoogleClientIdInput(syncStatus.googleClientId);
    }
    if (syncStatus.googleClientSecret) {
      setGoogleClientSecretInput(syncStatus.googleClientSecret);
    }
  }, [syncStatus]);

  const handleSaveAppsScript = async () => {
    try {
      const res = await fetch("/api/admin/set-apps-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: appsScriptUrlInput.trim() })
      });
      const data = await res.json();
      if (res.ok) {
        alert(data.message || "설정이 저장되었습니다.");
        fetchSyncStatus();
      } else {
        alert(data.error || "저장 실패");
      }
    } catch (err) {
      console.error(err);
      alert("서버 통신 실패");
    }
  };

  const handleSaveClientCredentials = async () => {
    try {
      const res = await fetch("/api/admin/set-client-credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          clientId: googleClientIdInput.trim(), 
          clientSecret: googleClientSecretInput.trim() 
        })
      });
      const data = await res.json();
      if (res.ok) {
        alert(data.message || "설정이 저장되었습니다.");
        fetchSyncStatus();
      } else {
        alert(data.error || "저장 실패");
      }
    } catch (err) {
      console.error(err);
      alert("서버 통신 실패");
    }
  };

  const handleLogin = async () => {
    setIsLoggingIn(true);
    try {
      const result = await googleSignIn();
      if (result) {
        // Send the token to the backend
        const res = await fetch("/api/admin/set-token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: result.accessToken,
            email: result.user.email,
            displayName: result.user.displayName,
          }),
        });

        if (res.ok) {
          await fetchSyncStatus();
          await fetchSubmissionsList();
        } else {
          alert("서버에 연동 토큰을 전송하지 못했습니다.");
        }
      }
    } catch (err: any) {
      console.error(err);
      alert(err.message || "구글 로그인에 실패했습니다.");
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await googleSignOut();
      await fetch("/api/admin/clear-token");
      await fetchSyncStatus();
      setSubmissionsList([]);
    } catch (err) {
      console.error(err);
    }
  };

  const handleForceSync = async () => {
    setIsSyncingAll(true);
    try {
      const res = await fetch("/api/admin/sync-all", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        alert(`동기화 성공: ${data.successCount}개 완료, 실패: ${data.failCount}개`);
        await fetchSyncStatus();
        await fetchSubmissionsList();
      } else {
        alert(data.error || "동기화에 실패했습니다.");
      }
    } catch (err) {
      console.error("Force sync failed:", err);
      alert("서버 연결에 실패했습니다.");
    } finally {
      setIsSyncingAll(false);
    }
  };

  // Save state to localStorage on changes
  useEffect(() => {
    localStorage.setItem("fair_worksheet_data", JSON.stringify(worksheetData));
  }, [worksheetData]);

  useEffect(() => {
    localStorage.setItem("fair_current_step_index", currentStepIndex.toString());
  }, [currentStepIndex]);

  const handleWorksheetChange = (updated: Partial<WorksheetData>) => {
    setWorksheetData((prev) => ({ ...prev, ...updated }));
  };

  const handleStepSelect = (stepId: StepId) => {
    const idx = STEPS.findIndex((s) => s.id === stepId);
    if (idx !== -1) {
      setCurrentStepIndex(idx);
    }
  };

  const handleNextStep = () => {
    if (currentStepIndex < STEPS.length - 1) {
      setCurrentStepIndex((prev) => prev + 1);
    }
  };

  const handlePrevStep = () => {
    if (currentStepIndex > 0) {
      setCurrentStepIndex((prev) => prev - 1);
    }
  };

  const handleReset = () => {
    if (window.confirm("정말로 전체 활동지 내용을 초기화하고 처음부터 다시 시작하시겠습니까?")) {
      setWorksheetData(INITIAL_WORKSHEET_DATA);
      setCurrentStepIndex(0);
      localStorage.removeItem("fair_worksheet_data");
      localStorage.removeItem("fair_current_step_index");
    }
  };

  const currentStep = STEPS[currentStepIndex] || STEPS[0];

  return (
    <div className="min-h-screen bg-[#F0F4FF] flex flex-col font-sans text-slate-800">
      
      {/* Universal Navigation Header */}
      <header className="sticky top-0 z-40 bg-indigo-900 px-5 sm:px-6 py-3.5 flex justify-between items-center shadow-md border-b border-indigo-950/20">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-tr from-indigo-500 to-indigo-600 rounded-xl flex items-center justify-center border border-indigo-400/30 shadow-md text-white transition-all hover:scale-105 duration-200">
            <GraduationCap className="w-5.5 h-5.5 text-yellow-300" />
          </div>
          <div>
            <h1 className="text-white text-base sm:text-xl font-black tracking-tight leading-none">
              2026학년도 대전성모여고 교육과정박람회
            </h1>
          </div>
        </div>

        {/* Header Badges */}
        <div className="flex gap-2 sm:gap-3 items-center">
          <span className="bg-white text-indigo-600 px-4 py-1.5 rounded-full text-xs font-black shadow-md uppercase tracking-wider flex items-center gap-1.5">
            <span className="w-2 h-2 bg-emerald-500 rounded-full animate-ping"></span>
            실시간 저장 중
          </span>
          <button 
            onClick={handleReset}
            title="초기화"
            className="p-2 text-indigo-100 hover:text-white hover:bg-indigo-700/50 rounded-xl transition-all"
          >
            <RotateCcw className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main container - Beautiful single-column layout optimized for focused study */}
      <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-6 flex flex-col gap-4 md:gap-6 overflow-hidden">
        
        {/* Right Column (Center area): Worksheets, Interactive activities, and Bottom Navigation */}
        <div className="flex-1 flex flex-col gap-4 md:gap-6 min-w-0">
          
          {/* Worksheet Scrollable Content Area */}
          <div className="flex-1 overflow-y-auto pr-0 md:pr-1 space-y-6 max-h-[calc(100vh-140px)] md:max-h-[calc(100vh-120px)] custom-scrollbar">
            <WorksheetView
              data={worksheetData}
              onChange={handleWorksheetChange}
              currentStepId={currentStep.id}
              onStepSelect={handleStepSelect}
              syncStatus={syncStatus}
              isLoggingIn={isLoggingIn}
              onLogin={handleLogin}
              onLogout={handleLogout}
              isAdmin={isAdmin}
            />
          </div>

        </div>

      </main>

      {/* Detailed Admin Control Dashboard */}
      {isAdmin && (
        <section className="w-full max-w-4xl mx-auto px-4 sm:px-6 pb-12 pt-6 border-t border-indigo-200/50 mt-6 bg-white/85 rounded-3xl shadow-xl backdrop-blur-md animate-fade-in">
          <div className="flex items-center justify-between border-b border-indigo-50 pb-4 mb-5">
            <div className="flex items-center gap-2">
              <span className="text-xl">🛠️</span>
              <h2 className="text-indigo-950 text-base sm:text-lg font-black tracking-tight">
                교사용 통합 관리자 대시보드
              </h2>
            </div>
            <button
              onClick={() => {
                fetchSyncStatus();
                fetchSubmissionsList();
              }}
              className="p-1.5 hover:bg-indigo-50 rounded-lg text-indigo-600 transition-colors flex items-center gap-1 text-[11px] font-bold cursor-pointer"
              title="새로고침"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              목록 갱신
            </button>
          </div>

          {/* Permanent Sync (Google Apps Script / Server-side Offline OAuth) Settings */}
          <div className="bg-gradient-to-br from-indigo-50 to-purple-50/60 border border-indigo-100/80 rounded-2xl p-5 mb-6">
            <h3 className="text-indigo-950 text-xs sm:text-sm font-black mb-2 flex items-center gap-2">
              <span>🔒 상시 무제한 구글 시트 자동 저장 설정</span>
              <span className="text-[9px] bg-indigo-200 text-indigo-800 px-2 py-0.5 rounded-full font-black uppercase">
                학생 단독 운영 모드용
              </span>
            </h3>
            <p className="text-slate-600 text-[11px] leading-relaxed mb-4">
              교육과정 박람회 등 <strong>학생들이 직접 스마트 기기로 사용하고 제출하는 환경</strong>에서는 교사 구글 토큰이 1시간 만에 만료되는 것을 방지하기 위해 아래 두 가지 방법 중 하나를 선택해 상시 동기화를 설정하시는 것을 강력히 권장합니다.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Option A: Google Apps Script Web App (Recommended) */}
              <div className="bg-white border border-indigo-100/50 rounded-xl p-4 flex flex-col justify-between shadow-sm">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-slate-800 text-xs font-black flex items-center gap-1">
                      <span>방법 1. Google Apps Script 연동</span>
                      <span className="text-[9px] bg-emerald-100 text-emerald-800 font-extrabold px-1.5 py-0.5 rounded">
                        가장 강력히 추천 ⭐
                      </span>
                    </h4>
                    {syncStatus.hasAppsScript && (
                      <span className="text-[10px] text-emerald-600 font-extrabold flex items-center gap-0.5">
                        ● 활성화됨
                      </span>
                    )}
                  </div>
                  <p className="text-slate-500 text-[10px] leading-normal mb-3">
                    구글 시트의 앱스 스크립트로 5줄의 웹앱을 만들어 연동하면 로그인 갱신 없이 무제한으로 영구 저장이 가능해집니다.
                  </p>

                  <div className="space-y-2">
                    <div>
                      <label className="text-[9.5px] text-slate-400 font-bold block mb-1">Apps Script 웹앱 URL</label>
                      <input
                        type="text"
                        value={appsScriptUrlInput}
                        onChange={(e) => setAppsScriptUrlInput(e.target.value)}
                        placeholder="https://script.google.com/macros/s/.../exec"
                        className="w-full text-xs font-semibold px-2.5 py-1.5 border border-slate-200 rounded-lg focus:outline-indigo-600 font-mono text-[10px]"
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowScriptInstructions(!showScriptInstructions)}
                    className="text-[10px] text-indigo-600 hover:text-indigo-800 font-bold flex items-center gap-0.5 underline cursor-pointer"
                  >
                    {showScriptInstructions ? "도움말 닫기 ▲" : "코드 복사 & 설명 보기 ▼"}
                  </button>
                  <div className="flex gap-1.5">
                    {syncStatus.hasAppsScript && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (confirm("Apps Script 연동을 중단하시겠습니까?")) {
                            setAppsScriptUrlInput("");
                            try {
                              const res = await fetch("/api/admin/set-apps-script", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ url: "" })
                              });
                              if (res.ok) {
                                alert("연동이 중단되었습니다.");
                                fetchSyncStatus();
                              }
                            } catch (e) {
                              console.error(e);
                            }
                          }
                        }}
                        className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold rounded-lg transition-colors cursor-pointer"
                      >
                        해제
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleSaveAppsScript}
                      className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black rounded-lg shadow-sm transition-colors cursor-pointer"
                    >
                      설정 저장 💾
                    </button>
                  </div>
                </div>
              </div>

              {/* Option B: Standard Server OAuth */}
              <div className="bg-white border border-indigo-100/50 rounded-xl p-4 flex flex-col justify-between shadow-sm">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-slate-800 text-xs font-black flex items-center gap-1">
                      <span>방법 2. 구글 OAuth 오프라인 연동</span>
                      <span className="text-[9px] bg-indigo-100 text-indigo-800 font-bold px-1.5 py-0.5 rounded">
                        API 연동형
                      </span>
                    </h4>
                    {syncStatus.hasRefreshToken && (
                      <span className="text-[10px] text-emerald-600 font-extrabold flex items-center gap-0.5">
                        ● Refresh Token 사용 중
                      </span>
                    )}
                  </div>
                  <p className="text-slate-500 text-[10px] leading-normal mb-3">
                    구글 Cloud 콘솔에서 직접 Client ID와 Client Secret을 발급받아 등록하면 오프라인 자동 로그인 토큰이 유지됩니다.
                  </p>

                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[9.5px] text-slate-400 font-bold block mb-1">Client ID</label>
                        <input
                          type="password"
                          value={googleClientIdInput}
                          onChange={(e) => setGoogleClientIdInput(e.target.value)}
                          placeholder={syncStatus.googleClientId ? "••••••••" : "Client ID 입력"}
                          className="w-full text-xs font-semibold px-2 py-1.5 border border-slate-200 rounded-lg focus:outline-indigo-600 font-mono text-[9px]"
                        />
                      </div>
                      <div>
                        <label className="text-[9.5px] text-slate-400 font-bold block mb-1">Client Secret</label>
                        <input
                          type="password"
                          value={googleClientSecretInput}
                          onChange={(e) => setGoogleClientSecretInput(e.target.value)}
                          placeholder={syncStatus.googleClientSecret ? "••••••••" : "Client Secret 입력"}
                          className="w-full text-xs font-semibold px-2 py-1.5 border border-slate-200 rounded-lg focus:outline-indigo-600 font-mono text-[9px]"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowOAuthSettings(!showOAuthSettings)}
                    className="text-[10px] text-indigo-600 hover:text-indigo-800 font-bold flex items-center gap-0.5 underline cursor-pointer"
                  >
                    {showOAuthSettings ? "도움말 닫기 ▲" : "사용 방법 보기 ▼"}
                  </button>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={handleSaveClientCredentials}
                      className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold rounded-lg transition-colors cursor-pointer"
                    >
                      저장
                    </button>
                    {syncStatus.googleClientId && syncStatus.googleClientSecret && (
                      <button
                        type="button"
                        onClick={() => {
                          const appUrl = window.location.origin;
                          window.location.href = `${appUrl}/api/admin/oauth-start`;
                        }}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black rounded-lg transition-colors flex items-center gap-0.5 cursor-pointer"
                      >
                        🔑 자동 로그인
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Expansions */}
            {showScriptInstructions && (
              <div className="mt-4 p-4 bg-slate-900 text-slate-100 rounded-xl font-mono text-[10px] space-y-3 shadow-inner max-h-[300px] overflow-y-auto">
                <div className="text-amber-300 font-bold text-xs">💡 [구글 앱스 스크립트 상시 연동 방법]</div>
                <ol className="list-decimal pl-4 space-y-1 text-slate-300">
                  <li>동기화할 구글 스프레드시트의 메뉴에서 <strong>[확장 프로그램] &gt; [Apps Script]</strong>를 클릭합니다.</li>
                  <li>기존 코드를 모두 지우고 아래의 코드 블록을 전체 복사하여 붙여넣습니다.</li>
                  <li>우측 상단 <strong>[배포] &gt; [새 배포]</strong>를 클릭합니다.</li>
                  <li>유형 선택에서 <strong>[웹앱]</strong>을 지정하고, 액세스 권한을 <strong>[모든 사용자(Anyone)]</strong>로 설정한 뒤 배포합니다.</li>
                  <li>액세스 승인이 나타나면 구글 계정으로 로그인 후 허용합니다.</li>
                  <li>발급된 <strong>[웹앱 URL]</strong>을 위 주소 입력칸에 붙여넣고 [설정 저장]을 누르면 완료됩니다!</li>
                </ol>
                <div className="border-t border-slate-700 pt-3">
                  <div className="flex justify-between items-center mb-1 text-indigo-300 font-bold">
                    <span>📋 붙여넣을 스크립트 코드</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(APPS_SCRIPT_CODE_SNIPPET);
                        alert("코드가 클립보드에 복사되었습니다!");
                      }}
                      className="px-1.5 py-0.5 bg-slate-800 hover:bg-slate-700 text-white rounded text-[9px] border border-slate-600 cursor-pointer"
                    >
                      코드 복사하기
                    </button>
                  </div>
                  <pre className="p-2 bg-slate-950 text-emerald-400 rounded overflow-x-auto text-[9.5px] leading-relaxed custom-scrollbar">
                    {APPS_SCRIPT_CODE_SNIPPET}
                  </pre>
                </div>
              </div>
            )}

            {showOAuthSettings && (
              <div className="mt-4 p-4 bg-indigo-950 text-indigo-100 rounded-xl text-[10.5px] space-y-2 leading-relaxed">
                <div className="text-amber-300 font-bold text-xs">💡 [구글 OAuth 상시 연동 방법]</div>
                <p>
                  1. <a href="https://console.cloud.google.com/" target="_blank" rel="noreferrer" className="underline font-bold text-emerald-400">구글 Cloud 콘솔</a>에 접속하여 새 프로젝트를 생성합니다.
                </p>
                <p>
                  2. <strong>[API 및 서비스] &gt; [OAuth 동의 화면]</strong>에서 외부 사용자로 동의 화면을 설정하고, 테스트 사용자에 교사 본인의 구글 이메일을 추가합니다.
                </p>
                <p>
                  3. <strong>[사용자 인증 정보] &gt; [사용자 인증 정보 만들기] &gt; [OAuth 클라이언트 ID]</strong>를 생성합니다. (유형: 웹 애플리케이션)
                </p>
                <p>
                  4. 승인된 리디렉션 URI에 <code className="bg-indigo-900 px-1 py-0.5 rounded text-yellow-300 font-mono text-[10px]">{window.location.origin}/api/admin/oauth-callback</code>을 정확하게 입력합니다.
                </p>
                <p>
                  5. 생성된 Client ID와 Client Secret을 위에 붙여넣고 저장한 후, <strong>[🔑 자동 로그인]</strong> 버튼을 통해 로그인을 진행하시면 100% 끊김 없는 상시 연동이 유지됩니다.
                </p>
              </div>
            )}
          </div>

          {/* Core Configuration & Status Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            {/* Google Sheets Connection Info */}
            <div className="bg-indigo-50/50 border border-indigo-100/60 rounded-2xl p-4 flex flex-col justify-between">
              <div>
                <h3 className="text-indigo-900 text-xs font-black mb-2">구글 스프레드시트 연동</h3>
                {syncStatus.hasToken ? (
                  <div className="space-y-1">
                    <p className="text-emerald-700 text-xs font-black flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
                      실시간 연동 중
                    </p>
                    <p className="text-[10px] text-slate-500 font-semibold truncate">
                      계정: {syncStatus.displayName || syncStatus.email}
                    </p>
                    <p className="text-[10px] text-slate-400 leading-tight">
                      시트 ID: <span className="font-mono text-[9px] select-all bg-indigo-100/50 px-1 rounded">...Nel70</span>
                    </p>
                  </div>
                ) : syncStatus.expired ? (
                  <div className="space-y-1">
                    <p className="text-red-600 text-xs font-black flex items-center gap-1">
                      ⚠️ 구글 연동 세션 만료됨
                    </p>
                    <p className="text-[10px] text-slate-500 leading-tight">
                      계정: {syncStatus.displayName || syncStatus.email}
                    </p>
                    <p className="text-[10px] text-amber-700 font-semibold leading-tight bg-amber-50 px-2 py-1 rounded border border-amber-200 mt-1">
                      인증 토큰이 만료되었습니다. 다시 로그인하여 연동을 갱신해 주시면 대기 중인 자료들이 자동으로 전송됩니다.
                    </p>
                  </div>
                ) : (
                  <div>
                    <p className="text-rose-600 text-xs font-bold">⚠️ 구글 연동 대기 중</p>
                    <p className="text-[10px] text-slate-400 leading-tight mt-1">
                      학생들이 제출한 데이터가 서버에 임시 보관 중입니다. 연동하는 즉시 구글 시트로 자동 전송됩니다.
                    </p>
                  </div>
                )}
              </div>
              <div className="mt-4 pt-3 border-t border-indigo-100/50 flex gap-2">
                {syncStatus.hasToken ? (
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black rounded-lg shadow-sm active:scale-95 transition-all cursor-pointer"
                  >
                    연동 해제 (로그아웃)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleLogin}
                    disabled={isLoggingIn}
                    className="w-full py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black rounded-lg shadow-sm active:scale-95 transition-all flex items-center justify-center gap-1 cursor-pointer"
                  >
                    {isLoggingIn ? "연동 중..." : syncStatus.expired ? "🔑 구글 로그인 연동 갱신" : "구글 계정 연동하기 📊"}
                  </button>
                )}
              </div>
            </div>

            {/* Sync Progress & Queue */}
            <div className="bg-emerald-50/50 border border-emerald-100/60 rounded-2xl p-4 flex flex-col justify-between">
              <div>
                <h3 className="text-emerald-900 text-xs font-black mb-2">동기화 상태 통계</h3>
                <div className="grid grid-cols-2 gap-2 mt-1">
                  <div>
                    <span className="text-[10px] text-slate-400 block font-semibold">총 제출 학생</span>
                    <strong className="text-slate-700 text-lg font-black">{syncStatus.totalSubmissions || submissionsList.length}명</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block font-semibold">시트 대기 중</span>
                    <strong className={`text-lg font-black ${(syncStatus.unsyncedCount || 0) > 0 ? "text-amber-600 font-extrabold animate-pulse" : "text-emerald-600"}`}>
                      {syncStatus.unsyncedCount || 0}개
                    </strong>
                  </div>
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-emerald-100/50">
                <button
                  type="button"
                  disabled={isSyncingAll || !syncStatus.hasToken || (syncStatus.unsyncedCount || 0) === 0}
                  onClick={handleForceSync}
                  className={`w-full py-1.5 text-[10px] font-black rounded-lg shadow-sm active:scale-95 transition-all flex items-center justify-center gap-1 border ${
                    !syncStatus.hasToken
                      ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed"
                      : (syncStatus.unsyncedCount || 0) === 0
                        ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed"
                        : "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 cursor-pointer"
                  }`}
                >
                  {isSyncingAll ? "동기화 진행 중..." : "🔄 대기 데이터 시트 전송하기"}
                </button>
              </div>
            </div>

            {/* Data Export Card */}
            <div className="bg-amber-50/50 border border-amber-100/60 rounded-2xl p-4 flex flex-col justify-between">
              <div>
                <h3 className="text-amber-950 text-xs font-black mb-2">엑셀 백업 및 수동 관리</h3>
                <p className="text-[10px] text-slate-500 leading-relaxed">
                  구글 시트 연동 여부와 관계없이 서버에 기록된 전체 학생 데이터를 즉시 한글 엑셀(CSV) 파일로 내려받아 백업할 수 있습니다.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-amber-100/50">
                <a
                  href="/api/admin/export-csv"
                  download
                  className="w-full py-1.5 bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-black rounded-lg shadow-sm active:scale-95 transition-all flex items-center justify-center gap-1 border border-amber-600 text-center cursor-pointer"
                >
                  📥 전체 데이터 CSV 다운로드
                </a>
              </div>
            </div>
          </div>

          {/* Live Student Submission Grid */}
          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl overflow-hidden p-3">
            <h3 className="text-slate-700 text-xs font-black mb-3 px-1 flex items-center justify-between">
              <span>📋 학생 실시간 제출 일람표 ({submissionsList.length}명 완료)</span>
              <span className="text-[10px] text-indigo-600 font-bold">가장 최근 제출이 위로 정렬됩니다</span>
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white max-h-[260px] custom-scrollbar">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-indigo-50/70 border-b border-indigo-100 text-indigo-950 font-black">
                    <th className="p-2.5 text-center">학번</th>
                    <th className="p-2.5">이름</th>
                    <th className="p-2.5">관심계열</th>
                    <th className="p-2.5">희망학과</th>
                    <th className="p-2.5 text-center">동기화 여부</th>
                    <th className="p-2.5 text-center">최종 기록 시간</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[11px] font-semibold text-slate-600">
                  {submissionsList.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-8 text-slate-400 font-medium bg-white">
                        아직 제출된 스마트 활동지 데이터가 없습니다.
                      </td>
                    </tr>
                  ) : (
                    [...submissionsList].reverse().map((sub, idx) => (
                      <tr key={sub.studentId || idx} className="hover:bg-slate-50/50 transition-colors">
                        <td className="p-2.5 font-mono text-center text-slate-900 font-black">{sub.studentId}</td>
                        <td className="p-2.5 text-slate-900 font-black">{sub.studentName}</td>
                        <td className="p-2.5 max-w-[120px] truncate">{sub.interestField || "-"}</td>
                        <td className="p-2.5 max-w-[140px] truncate">{sub.desiredDept || "-"}</td>
                        <td className="p-2.5 text-center">
                          {sub.synced ? (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
                              동기화 완료
                            </span>
                          ) : (
                            <div className="flex flex-col items-center gap-1">
                              <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-amber-50 text-amber-700 border border-amber-200 animate-pulse">
                                대기 중
                              </span>
                              {sub.syncError && (
                                <span className="text-[9px] text-red-600 font-semibold max-w-[150px] truncate leading-tight block" title={sub.syncError}>
                                  {sub.syncError}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 font-mono text-center text-slate-400 text-[10px]">{sub.lastUpdated || "-"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
      {!isAdmin ? (
        <footer className="py-6 border-t border-slate-200/50 mt-12 bg-white/50 text-center">
          <p className="text-[10px] text-slate-400 font-semibold">
            © 2026학년도 대전성모여고 교육과정박람회 스마트 활동지 |{" "}
            <button 
              onClick={() => {
                const url = new URL(window.location.href);
                url.searchParams.set("admin", "true");
                window.location.href = url.toString();
              }}
              className="text-indigo-500 hover:text-indigo-700 underline font-black cursor-pointer"
            >
              교사용 관리자 대시보드
            </button>
          </p>
        </footer>
      ) : (
        <footer className="py-6 border-t border-slate-200/50 mt-12 bg-white/50 text-center">
          <p className="text-[10px] text-slate-400 font-semibold">
            관리자 모드 활성화됨 |{" "}
            <button 
              onClick={() => {
                const url = new URL(window.location.href);
                url.searchParams.delete("admin");
                window.location.href = url.toString();
              }}
              className="text-rose-500 hover:text-rose-700 underline font-black cursor-pointer"
            >
              학생 모드로 전환
            </button>
          </p>
        </footer>
      )}
    </div>
  );
}
