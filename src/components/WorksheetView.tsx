import React, { useState } from "react";
import { WorksheetData, StepId } from "../types";
import { 
  User, 
  Award, 
  Compass, 
  HelpCircle, 
  BookOpen, 
  MessageSquare, 
  CheckSquare, 
  Calendar, 
  ChevronRight, 
  Flame,
  Database,
  CheckCircle,
  RefreshCw,
  AlertTriangle,
  Send
} from "lucide-react";

interface WorksheetViewProps {
  data: WorksheetData;
  onChange: (updated: Partial<WorksheetData>) => void;
  currentStepId: StepId;
  onStepSelect: (stepId: StepId) => void;
  syncStatus: {
    hasToken: boolean;
    email: string | null;
    displayName: string | null;
    expired: boolean;
  };
  isLoggingIn: boolean;
  onLogin: () => void;
  onLogout: () => void;
  isAdmin?: boolean;
}

export default function WorksheetView({ 
  data, 
  onChange, 
  currentStepId, 
  onStepSelect,
  syncStatus,
  isLoggingIn,
  onLogin,
  onLogout,
  isAdmin = false
}: WorksheetViewProps) {
  
  const [submittingSteps, setSubmittingSteps] = useState<Record<string, boolean>>({});
  const [submittedSteps, setSubmittedSteps] = useState<Record<string, boolean>>({});
  const [submitErrors, setSubmitErrors] = useState<Record<string, string | null>>({});
  const [stepSyncStatus, setStepSyncStatus] = useState<Record<string, { synced: boolean; message?: string }>>({});

  const getProgressStats = () => {
    let filledCount = 0;
    const totalCount = 10;
    
    if (data.studentId && data.studentName) filledCount++;
    if (data.interestField) filledCount++;
    if (data.desiredDept || data.careerHope) filledCount++;
    if (data.quizScore !== null) filledCount++;
    if (data.searchedSubjects) filledCount++;
    if (data.seniorTips) filledCount++;
    if (data.teacherConsultation) filledCount++;
    if (data.simulationCompleted || data.reservationCompleted) filledCount++;
    if (data.checklist_teacherConsulted || data.checklist_deptExplored || data.checklist_gpaSystemUnderstood || data.checklist_creditsCompleted) filledCount++;
    if (data.finalRegistrationCompleted) filledCount++;
    
    return { filledCount, totalCount, percent: Math.round((filledCount / totalCount) * 100) };
  };

  const handleSubmitStep = async (stepId: string) => {
    if (!data.studentId || !data.studentName) {
      setSubmitErrors(prev => ({ ...prev, [stepId]: "시작 단계에서 학번과 이름을 먼저 입력해 주세요!" }));
      setTimeout(() => {
        setSubmitErrors(prev => ({ ...prev, [stepId]: null }));
      }, 4000);
      return;
    }

    setSubmittingSteps(prev => ({ ...prev, [stepId]: true }));
    setSubmitErrors(prev => ({ ...prev, [stepId]: null }));
    try {
      const res = await fetch("/api/submit-sheet", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ worksheetData: data })
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "제출에 실패했습니다.");
      }

      const resData = await res.json();
      setStepSyncStatus(prev => ({
        ...prev,
        [stepId]: { 
          synced: !!resData.synced, 
          message: resData.message,
          syncError: resData.syncError 
        }
      }));

      setSubmittedSteps(prev => ({ ...prev, [stepId]: true }));
      setTimeout(() => {
        setSubmittedSteps(prev => ({ ...prev, [stepId]: false }));
      }, 4500);
    } catch (err: any) {
      console.error(err);
      setSubmitErrors(prev => ({ ...prev, [stepId]: err.message || "제출에 실패했습니다." }));
    } finally {
      setSubmittingSteps(prev => ({ ...prev, [stepId]: false }));
    }
  };

  const renderSubmitButton = (stepId: string, isDataValid: boolean) => {
    const isSubmitting = submittingSteps[stepId];
    const isSubmitted = submittedSteps[stepId];
    const error = submitErrors[stepId];
    const hasToken = syncStatus.hasToken;

    return (
      <div className="pt-3 mt-3 border-t border-indigo-50/70 flex flex-col gap-1.5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
          {error ? (
            <p className="text-[10px] text-red-600 font-bold flex items-center gap-1 max-w-[200px] sm:max-w-xs">
              <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 text-red-500" />
              {error}
            </p>
          ) : isSubmitted ? (
            <div className="flex flex-col gap-0.5">
              <p className="text-[10px] font-bold flex items-center gap-1">
                <CheckCircle className={`w-3.5 h-3.5 ${stepSyncStatus[stepId]?.synced ? "text-emerald-500" : "text-amber-500 animate-pulse"}`} />
                <span className={stepSyncStatus[stepId]?.synced ? "text-emerald-600" : "text-amber-600"}>
                  {stepSyncStatus[stepId]?.synced ? "구글 시트 반영 성공!" : "서버 임시 보관 (구글 시트 대기)"}
                </span>
              </p>
              {!stepSyncStatus[stepId]?.synced && stepSyncStatus[stepId]?.syncError && (
                <p className="text-[9px] text-amber-700 font-semibold bg-amber-50 px-2 py-0.5 rounded border border-amber-200 mt-1 max-w-xs leading-tight">
                  ⚠️ {isAdmin ? stepSyncStatus[stepId]?.syncError : "서버 임시 보관 완료! (교사용 구글 시트 자동 동기화 대기)"}
                </p>
              )}
            </div>
          ) : (
            <p className="text-[10px] text-slate-400 font-semibold">
              {hasToken ? "✓ 구글 시트에 실시간 반영됩니다." : "⚡ 서버 임시저장 가능 (구글 시트 연동 대기 중)"}
            </p>
          )}

          <button
            type="button"
            disabled={isSubmitting || !isDataValid}
            onClick={() => handleSubmitStep(stepId)}
            className={`px-3 py-2 rounded-xl text-[11px] font-black flex items-center gap-1 transition-all transform active:scale-95 border ${
              isSubmitted
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : !isDataValid
                  ? "bg-indigo-50/50 text-indigo-300 border-indigo-100/50 cursor-not-allowed"
                  : "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 shadow-sm cursor-pointer"
            }`}
          >
            {isSubmitting ? (
              <>
                <RefreshCw className="w-3 h-3 animate-spin" />
                전송 중...
              </>
            ) : isSubmitted ? (
              "제출 완료 ✓"
            ) : (
              <>
                <Send className="w-2.5 h-2.5" />
                활동 정보 제출 📤
              </>
            )}
          </button>
        </div>
      </div>
    );
  };
  
  const interestFields = [
    { key: "인문", color: "bg-red-400" },
    { key: "사회", color: "bg-orange-400" },
    { key: "자연", color: "bg-green-500" },
    { key: "공학", color: "bg-blue-400" },
    { key: "의약", color: "bg-indigo-400" },
    { key: "교육", color: "bg-purple-400" },
    { key: "예체능", color: "bg-pink-400" }
  ];

  const handleInterestSelect = (field: string) => {
    onChange({ interestField: field });
  };

  const getSectionStatusClass = (stepId: StepId) => {
    if (currentStepId === stepId) {
      return "ring-4 ring-indigo-500 shadow-2xl border-indigo-400 scale-[1.01] bg-indigo-50/20 rounded-[28px]";
    }
    return "border-indigo-100 hover:border-indigo-200 bg-white shadow-lg hover:shadow-xl rounded-[28px]";
  };

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6">
      {/* Worksheet Header containing only Student ID & Name */}
      <div className="relative py-2.5 px-4 text-center rounded-2xl bg-gradient-to-r from-indigo-950 via-indigo-900 to-slate-950 text-white border border-white/15 shadow-xl overflow-hidden">
        {/* Background Decorative patterns */}
        <div className="absolute top-0 right-0 w-48 h-48 bg-indigo-500 rounded-full mix-blend-multiply filter blur-3xl opacity-20 -translate-y-16 translate-x-16"></div>
        <div className="absolute bottom-0 left-0 w-48 h-48 bg-purple-500 rounded-full mix-blend-multiply filter blur-3xl opacity-20 translate-y-16 -translate-x-16"></div>
        
        <div className="relative z-10 flex flex-col items-center justify-center">
          {/* Student ID & Name input cards (시작 단계) */}
          <div 
            onClick={() => onStepSelect("start")}
            className={`inline-flex flex-wrap justify-center items-center gap-4 py-1.5 px-3.5 rounded-xl cursor-pointer transition-all ${
              currentStepId === "start"
                ? "bg-indigo-600/30 border border-indigo-400/50 shadow-md"
                : "bg-indigo-950/30 border border-indigo-800/30 hover:bg-indigo-950/50"
            }`}
          >
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-indigo-300 tracking-wider">학번:</span>
              <input
                type="text"
                value={data.studentId}
                onChange={(e) => onChange({ studentId: e.target.value })}
                placeholder="학번 입력"
                className="px-2.5 py-1 text-xs bg-slate-950/60 border border-indigo-700/50 text-white rounded-lg focus:outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400/40 font-semibold w-24 text-center placeholder-indigo-400/60 transition-all duration-150"
                onClick={(e) => e.stopPropagation()}
              />
            </div>
            <div className="h-3 w-px bg-indigo-800/60 hidden sm:block"></div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-indigo-300 tracking-wider">이름:</span>
              <input
                type="text"
                value={data.studentName}
                onChange={(e) => onChange({ studentName: e.target.value })}
                placeholder="이름 입력"
                className="px-2.5 py-1 text-xs bg-slate-950/60 border border-indigo-700/50 text-white rounded-lg focus:outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400/40 font-semibold w-24 text-center placeholder-indigo-400/60 transition-all duration-150"
                onClick={(e) => e.stopPropagation()}
              />
            </div>
            {currentStepId === "start" && (
              <span className="text-[10px] font-black px-2 py-0.5 bg-yellow-400 text-indigo-950 rounded-md animate-pulse shadow-sm">
                입력 중 ✨
              </span>
            )}
          </div>
        </div>
      </div>



      {/* Grid of Sections matching the PDF content */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        
        {/* Step 1: 흥미계열 TEST */}
        <div 
          onClick={() => onStepSelect("step1")}
          className={`p-6 border transition-all space-y-4 cursor-pointer ${getSectionStatusClass("step1")}`}
        >
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <span className="flex items-center justify-center w-9 h-9 rounded-2xl bg-indigo-100 text-indigo-800 font-black text-sm">
                1
              </span>
              <div>
                <h3 className="font-black text-indigo-950 text-base">흥미계열 TEST</h3>
                <p className="text-xs text-indigo-500/80 font-medium">자신의 흥미계열 TEST 결과를 선택하세요.</p>
              </div>
            </div>
            {data.interestField && (
              <span className="px-3 py-1 bg-indigo-600 text-white text-xs font-black rounded-full shadow-sm">
                #{data.interestField}
              </span>
            )}
          </div>

          {/* Interactive Graph Selection */}
          <div className="space-y-2 pt-2">
            <div className="flex justify-between items-end h-28 px-2 gap-1.5 border-b-2 border-indigo-50">
              {interestFields.map((field) => {
                const isSelected = data.interestField === field.key;
                return (
                  <button
                    key={field.key}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleInterestSelect(field.key);
                    }}
                    className="flex flex-col items-center flex-1 group focus:outline-none"
                  >
                    {/* Bar representation */}
                    <div className="w-full relative flex justify-center">
                      <div className={`w-full max-w-[32px] rounded-t-xl transition-all ${field.color} ${
                        isSelected 
                          ? "h-20 ring-4 ring-yellow-400 scale-110 shadow-lg" 
                          : "h-12 opacity-50 group-hover:opacity-90 group-hover:h-16"
                      }`}>
                        {isSelected && (
                          <div className="absolute -top-7 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[10px] font-black px-2 py-0.5 rounded-lg shadow-md whitespace-nowrap">
                            선택됨
                          </div>
                        )}
                      </div>
                    </div>
                    <span className={`text-[11px] mt-2 font-black ${isSelected ? "text-indigo-600" : "text-slate-400"}`}>
                      {field.key}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-center text-indigo-400 font-semibold italic">
              * 막대 그래프를 직접 터치하여 바로 선택할 수도 있습니다.
            </p>
          </div>
          {renderSubmitButton("step1", !!data.interestField)}
        </div>

        {/* Step 2: 희망 학과 및 진로 희망 */}
        <div 
          onClick={() => onStepSelect("step2")}
          className={`p-6 border transition-all space-y-4 cursor-pointer ${getSectionStatusClass("step2")}`}
        >
          <div className="flex items-center gap-3">
            <span className="flex items-center justify-center w-9 h-9 rounded-2xl bg-indigo-100 text-indigo-800 font-black text-sm">
              2
            </span>
            <div>
              <h3 className="font-black text-indigo-950 text-base">희망 학과 & 진로 희망</h3>
              <p className="text-xs text-indigo-500/80 font-medium">나의 꿈과 진로 희망을 적어주세요.</p>
            </div>
          </div>

          <div className="space-y-4 pt-1">
            <div>
              <label className="block text-xs font-black text-indigo-900 mb-1">희망 학과명</label>
              <input
                type="text"
                value={data.desiredDept}
                onChange={(e) => onChange({ desiredDept: e.target.value })}
                placeholder="예: 인공지능공학과, 생명과학부"
                className="w-full px-4 py-2.5 text-sm bg-slate-50 border-2 border-indigo-100 rounded-2xl focus:outline-none focus:border-indigo-500 text-slate-800 font-bold"
                onClick={(e) => e.stopPropagation()}
              />
            </div>
            <div>
              <label className="block text-xs font-black text-indigo-900 mb-1">진로 희망 / 희망 직업</label>
              <input
                type="text"
                value={data.careerHope}
                onChange={(e) => onChange({ careerHope: e.target.value })}
                placeholder="예: 첨단 자율주행 차량 개발자"
                className="w-full px-4 py-2.5 text-sm bg-slate-50 border-2 border-indigo-100 rounded-2xl focus:outline-none focus:border-indigo-500 text-slate-800 font-bold"
                onClick={(e) => e.stopPropagation()}
              />
            </div>
          </div>
          {renderSubmitButton("step2", !!data.desiredDept && !!data.careerHope)}
        </div>

        {/* Step 3: 고교학점제 퀴즈 */}
        <div 
          onClick={() => onStepSelect("step3")}
          className={`p-6 border transition-all space-y-4 cursor-pointer ${getSectionStatusClass("step3")}`}
        >
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <span className="flex items-center justify-center w-9 h-9 rounded-2xl bg-indigo-100 text-indigo-800 font-black text-sm">
                3
              </span>
              <div>
                <h3 className="font-black text-indigo-950 text-base">고교학점제 퀴즈</h3>
                <p className="text-xs text-indigo-500/80 font-medium">퀴즈 통과 후 획득한 스탬프 개수입니다.</p>
              </div>
            </div>
            {data.quizScore !== null && (
              <span className={`px-2.5 py-1 text-xs font-black rounded-lg ${
                data.quizScore >= 9 ? "bg-emerald-100 text-emerald-800" : "bg-yellow-100 text-yellow-800"
              }`}>
                {data.quizScore}개 통과 {data.quizScore >= 9 ? "(추천 기준 충족!)" : ""}
              </span>
            )}
          </div>

          <div className="flex items-center justify-center gap-6 pt-2">
            <div className="text-center">
              <span className="text-[11px] font-black text-slate-400 block mb-1">점수 입력</span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  max="10"
                  value={data.quizScore === null ? "" : data.quizScore}
                  onChange={(e) => {
                    const val = e.target.value === "" ? null : parseInt(e.target.value);
                    onChange({ quizScore: val !== null && val >= 0 && val <= 10 ? val : null });
                  }}
                  placeholder="0"
                  className="w-16 px-3 py-2 text-center text-xl font-extrabold bg-slate-50 border-2 border-indigo-100 rounded-2xl focus:outline-none focus:border-indigo-500 text-indigo-600"
                  onClick={(e) => e.stopPropagation()}
                />
                <span className="text-base font-black text-slate-500">/ 10 개</span>
              </div>
            </div>
            <div className="text-left text-xs text-slate-500 max-w-xs space-y-1">
              <p className="font-black text-indigo-600 flex items-center gap-1">
                ⭐ 9개 이상 점수를 획득해 보세요!
              </p>
              <p className="leading-relaxed">
                안내 가이드와 상담하기 전에 고교학점제 퀴즈 부스에서 스탬프를 먼저 얻으면 좋습니다.
              </p>
            </div>
          </div>
          {renderSubmitButton("step3", data.quizScore !== null)}
        </div>

        {/* Step 4: 학과 살펴보기 */}
        <div 
          onClick={() => onStepSelect("step4")}
          className={`p-6 border transition-all space-y-4 cursor-pointer ${getSectionStatusClass("step4")}`}
        >
          <div className="flex items-center gap-3">
            <span className="flex items-center justify-center w-9 h-9 rounded-2xl bg-indigo-100 text-indigo-800 font-black text-sm">
              4
            </span>
            <div>
              <h3 className="font-black text-indigo-950 text-base">학과 살펴보기 (대학 전공 과목)</h3>
              <p className="text-xs text-indigo-500/80 font-medium">대학에서 중요하게 다루는 전공 과목들을 찾아보세요.</p>
            </div>
          </div>

          <div className="pt-1">
            <label className="block text-xs font-black text-indigo-900 mb-1">대학 입학 후에 배우는 주요 전공 과목</label>
            <textarea
              value={data.searchedSubjects}
              onChange={(e) => onChange({ searchedSubjects: e.target.value })}
              placeholder="예: 미적분학, 확률 및 통계, 컴퓨터 시스템 기초, 알고리즘 실습 등"
              rows={3}
              className="w-full px-4 py-2.5 text-sm bg-slate-50 border-2 border-indigo-100 rounded-2xl focus:outline-none focus:border-indigo-500 text-slate-800 font-bold resize-none"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
          {renderSubmitButton("step4", !!data.searchedSubjects)}
        </div>

        {/* Step 5: 교육과정 전문가(선배) 상담 */}
        <div 
          onClick={() => onStepSelect("step5")}
          className={`p-6 border transition-all space-y-4 cursor-pointer ${getSectionStatusClass("step5")}`}
        >
          <div className="flex items-center gap-3">
            <span className="flex items-center justify-center w-9 h-9 rounded-2xl bg-indigo-100 text-indigo-800 font-black text-sm">
              5
            </span>
            <div>
              <h3 className="font-black text-indigo-950 text-base">교육과정 전문가(선배) 상담</h3>
              <p className="text-xs text-indigo-500/80 font-medium">선배 멘토들과 나눈 대화 중 도움이 된 팁을 메모하세요.</p>
            </div>
          </div>

          <div className="pt-1">
            <label className="block text-xs font-black text-indigo-900 mb-1">선배들이 조언해 준 과목 선택 및 학습 꿀팁</label>
            <textarea
              value={data.seniorTips}
              onChange={(onChangeVal) => onChange({ seniorTips: onChangeVal.target.value })}
              placeholder="상담을 통해 알게 된 학습 비법이나 선택 과목에 대한 팁을 자유롭게 기록해 보세요."
              rows={3}
              className="w-full px-4 py-2.5 text-sm bg-slate-50 border-2 border-indigo-100 rounded-2xl focus:outline-none focus:border-indigo-500 text-slate-800 font-bold resize-none"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
          {renderSubmitButton("step5", !!data.seniorTips)}
        </div>

        {/* Step 6: 선생님 진로 학업 상담 */}
        <div 
          onClick={() => onStepSelect("step6_10")}
          className={`p-6 border transition-all space-y-4 cursor-pointer ${getSectionStatusClass("step6_10")}`}
        >
          <div className="flex items-center gap-3">
            <span className="flex items-center justify-center w-9 h-9 rounded-2xl bg-indigo-100 text-indigo-800 font-black text-sm">
              6
            </span>
            <div>
              <h3 className="font-black text-indigo-950 text-base">선생님 진로 학업 상담</h3>
              <p className="text-xs text-indigo-500/80 font-medium">선생님과 설계 상담 후 권장 지도 내용을 적습니다.</p>
            </div>
          </div>

          <div className="pt-1">
            <label className="block text-xs font-black text-indigo-900 mb-1">상담 요약 및 학업 지도 코멘트</label>
            <textarea
              value={data.teacherConsultation}
              onChange={(onChangeVal) => onChange({ teacherConsultation: onChangeVal.target.value })}
              placeholder="교사 피드백이나 진로 관련 추가 선택지도 등 상담 내용을 기록해 보세요."
              rows={3}
              className="w-full px-4 py-2.5 text-sm bg-slate-50 border-2 border-indigo-100 rounded-2xl focus:outline-none focus:border-indigo-500 text-slate-800 font-bold resize-none"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
          {renderSubmitButton("step6_10", !!data.teacherConsultation)}
        </div>

        {/* Step 7: 수강신청 시뮬레이터 및 상담 예약 */}
        <div 
          onClick={() => onStepSelect("step7")}
          className={`p-6 border transition-all space-y-4 cursor-pointer ${getSectionStatusClass("step7")}`}
        >
          <div className="flex items-center gap-3">
            <span className="flex items-center justify-center w-9 h-9 rounded-2xl bg-indigo-100 text-indigo-800 font-black text-sm">
              7
            </span>
            <div>
              <h3 className="font-black text-indigo-950 text-base">수강신청 시뮬레이터 & 상담 예약</h3>
              <p className="text-xs text-indigo-500/80 font-medium">모의 체험과 예약을 완료하셨는지 체크하세요.</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange({ simulationCompleted: !data.simulationCompleted });
              }}
              className={`p-4 rounded-2xl border-2 transition-all transform active:scale-95 text-center flex flex-col items-center justify-center ${
                data.simulationCompleted 
                  ? "bg-indigo-650 bg-indigo-600 border-indigo-600 text-white shadow-lg font-black" 
                  : "bg-white border-indigo-100 text-indigo-900 hover:bg-indigo-50 font-bold"
              }`}
            >
              <span className="text-[10px] opacity-75 uppercase tracking-wider mb-1 font-bold">수강신청 시뮬레이션</span>
              {data.simulationCompleted ? "✅ 모의 신청 완료" : "❌ 모의 신청 필요"}
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange({ reservationCompleted: !data.reservationCompleted });
              }}
              className={`p-4 rounded-2xl border-2 transition-all transform active:scale-95 text-center flex flex-col items-center justify-center ${
                data.reservationCompleted 
                  ? "bg-indigo-650 bg-indigo-600 border-indigo-600 text-white shadow-lg font-black" 
                  : "bg-white border-indigo-100 text-indigo-900 hover:bg-indigo-50 font-bold"
              }`}
            >
              <span className="text-[10px] opacity-75 uppercase tracking-wider mb-1 font-bold">진로상담 예약 현황</span>
              {data.reservationCompleted ? "✅ 방문 예약 완료" : "❌ 방문 예약 필요"}
            </button>
          </div>
          {renderSubmitButton("step7", data.simulationCompleted || data.reservationCompleted)}
        </div>

        {/* Step 8: 과목선택 체크리스트 */}
        <div 
          onClick={() => onStepSelect("step8")}
          className={`p-6 border transition-all space-y-4 cursor-pointer ${getSectionStatusClass("step8")}`}
        >
          <div className="flex items-center gap-3">
            <span className="flex items-center justify-center w-9 h-9 rounded-2xl bg-indigo-100 text-indigo-800 font-black text-sm">
              8
            </span>
            <div>
              <h3 className="font-black text-indigo-950 text-base">과목선택 체크리스트</h3>
              <p className="text-xs text-indigo-500/80 font-medium font-bold">필수 4대 체크리스트 완료 확인</p>
            </div>
          </div>

          <div className="space-y-2.5 pt-1" onClick={(e) => e.stopPropagation()}>
            <label className="flex items-center gap-3 p-2.5 bg-slate-50 border border-indigo-50/50 rounded-xl hover:bg-indigo-50/50 cursor-pointer text-xs font-bold text-indigo-950 transition-all">
              <input
                type="checkbox"
                checked={data.checklist_teacherConsulted}
                onChange={(e) => onChange({ checklist_teacherConsulted: e.target.checked })}
                className="w-5 h-5 rounded text-indigo-650 accent-indigo-600 border-indigo-300 focus:ring-indigo-500"
              />
              <span>선생님과 상담을 1회 이상 하였는가?</span>
            </label>

            <label className="flex items-center gap-3 p-2.5 bg-slate-50 border border-indigo-50/50 rounded-xl hover:bg-indigo-50/50 cursor-pointer text-xs font-bold text-indigo-950 transition-all">
              <input
                type="checkbox"
                checked={data.checklist_deptExplored}
                onChange={(e) => onChange({ checklist_deptExplored: e.target.checked })}
                className="w-5 h-5 rounded text-indigo-650 accent-indigo-600 border-indigo-300 focus:ring-indigo-500"
              />
              <span>전공 희망 학과에 대한 탐색이 충분히 이루어졌는가?</span>
            </label>

            <label className="flex items-center gap-3 p-2.5 bg-slate-50 border border-indigo-50/50 rounded-xl hover:bg-indigo-50/50 cursor-pointer text-xs font-bold text-indigo-950 transition-all">
              <input
                type="checkbox"
                checked={data.checklist_gpaSystemUnderstood}
                onChange={(e) => onChange({ checklist_gpaSystemUnderstood: e.target.checked })}
                className="w-5 h-5 rounded text-indigo-650 accent-indigo-600 border-indigo-300 focus:ring-indigo-500"
              />
              <span>희망 대학의 내신 반영 방식을 정확하게 알고 있는가?</span>
            </label>

            <label className="flex items-center gap-3 p-2.5 bg-slate-50 border border-indigo-50/50 rounded-xl hover:bg-indigo-50/50 cursor-pointer text-xs font-bold text-indigo-950 transition-all">
              <input
                type="checkbox"
                checked={data.checklist_creditsCompleted}
                onChange={(e) => onChange({ checklist_creditsCompleted: e.target.checked })}
                className="w-5 h-5 rounded text-indigo-650 accent-indigo-600 border-indigo-300 focus:ring-indigo-500"
              />
              <span>교과 174학점, 창체 18학점, 총 192학점을 충족하였는가?</span>
            </label>
          </div>
          {renderSubmitButton("step8", data.checklist_teacherConsulted || data.checklist_deptExplored || data.checklist_gpaSystemUnderstood || data.checklist_creditsCompleted)}
        </div>

        {/* Step 9: 최종 수강신청 */}
        <div 
          onClick={() => onStepSelect("step9_11")}
          className={`p-6 border transition-all space-y-4 cursor-pointer md:col-span-2 ${getSectionStatusClass("step9_11")}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="flex items-center justify-center w-9 h-9 rounded-2xl bg-indigo-100 text-indigo-800 font-black text-sm">
                9
              </span>
              <div>
                <h3 className="font-black text-indigo-950 text-base">최종 수강신청 완료</h3>
                <p className="text-xs text-indigo-500/80 font-medium font-bold">진로 학업 설계를 마쳤다면 본교 최종 수강신청을 완료해 승인을 받으세요.</p>
              </div>
            </div>
            
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange({ finalRegistrationCompleted: !data.finalRegistrationCompleted });
              }}
              className={`px-5 py-2.5 text-sm rounded-2xl font-black transition-all shadow-md transform active:scale-95 ${
                data.finalRegistrationCompleted 
                  ? "bg-pink-600 text-white border-2 border-pink-500 shadow-pink-200" 
                  : "bg-white border-2 border-pink-300 text-pink-650 hover:bg-pink-50"
              }`}
            >
              {data.finalRegistrationCompleted ? "✨ 수강신청 승인 완료" : "❌ 최종 수강신청 미승인"}
            </button>
          </div>
          {renderSubmitButton("step9_11", data.finalRegistrationCompleted)}
        </div>

      </div>

      {/* Final Summary & Overall Submission Section */}
      <div className="bg-gradient-to-br from-indigo-600 via-indigo-700 to-indigo-900 text-white rounded-[28px] border-4 border-indigo-400 p-6 sm:p-8 shadow-xl relative overflow-hidden mt-8">
        <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500 rounded-full mix-blend-multiply filter blur-2xl opacity-40 translate-x-10 -translate-y-10"></div>
        <div className="relative z-10 flex flex-col md:flex-row justify-between items-stretch md:items-center gap-6">
          <div className="space-y-3 flex-1">
            <h3 className="text-xl font-black flex items-center gap-2">
              <span>🚀</span> 전체 활동지 최종 제출
            </h3>
            <p className="text-xs text-indigo-100 font-bold leading-relaxed">
              학번, 이름 및 1~9번 탐색 결과를 모두 확인한 후 최종 제출해 주세요. 제출된 내용은 교사 구글 스프레드시트에 실시간으로 영구 저장됩니다.
            </p>
            
            {/* Progress Bar */}
            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between text-xs font-black">
                <span>활동지 작성률</span>
                <span>{getProgressStats().percent}% ({getProgressStats().filledCount} / {getProgressStats().totalCount} 완료)</span>
              </div>
              <div className="w-full bg-indigo-950/50 rounded-full h-2.5 overflow-hidden">
                <div 
                  className="bg-yellow-400 h-full rounded-full transition-all duration-500" 
                  style={{ width: `${getProgressStats().percent}%` }}
                ></div>
              </div>
            </div>
          </div>
          
          <div className="flex flex-col justify-center items-stretch sm:items-end gap-3 flex-shrink-0 min-w-[200px]">
            {/* ID & Name validation message */}
            {(!data.studentId || !data.studentName) ? (
              <p className="text-center sm:text-right text-xs text-yellow-300 font-black animate-pulse">
                ⚠️ 상단의 학번과 이름을 먼저 입력하세요!
              </p>
            ) : !syncStatus.hasToken ? (
              <p className="text-center sm:text-right text-xs text-indigo-200 font-bold">
                ⚡ 즉시 서버 영구 저장 및 구글 시트 백그라운드 대기 완료!
              </p>
            ) : (
              <p className="text-center sm:text-right text-xs text-emerald-300 font-black">
                ✓ 구글 시트 실시간 동기화 활성화 상태!
              </p>
            )}

            <button
              type="button"
              disabled={submittingSteps["final_submit"] || !data.studentId || !data.studentName}
              onClick={() => handleSubmitStep("final_submit")}
              className={`py-3.5 px-6 rounded-2xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition-all transform active:scale-95 shadow-md border-2 ${
                submittedSteps["final_submit"]
                  ? "bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-400"
                  : (!data.studentId || !data.studentName)
                    ? "bg-indigo-800 text-indigo-400 border-indigo-700 cursor-not-allowed shadow-none"
                    : "bg-yellow-400 hover:bg-yellow-500 text-indigo-950 border-yellow-300 font-black cursor-pointer"
              }`}
            >
              {submittingSteps["final_submit"] ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  전송 중...
                </>
              ) : submittedSteps["final_submit"] ? (
                "최종 제출 완료 ✓ (서버 저장 성공)"
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  전체 활동지 최종 제출하기 📤
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
