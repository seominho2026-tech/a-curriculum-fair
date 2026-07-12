export interface WorksheetData {
  studentId: string;
  studentName: string;
  interestField: string; // 인문, 사회, 자연, 공학, 의약, 교육, 예체능 중 하나
  desiredDept: string;
  careerHope: string;
  quizScore: number | null; // 0~10
  searchedSubjects: string;
  seniorTips: string;
  teacherConsultation: string;
  simulationCompleted: boolean;
  reservationCompleted: boolean;
  checklist_teacherConsulted: boolean;
  checklist_deptExplored: boolean;
  checklist_gpaSystemUnderstood: boolean;
  checklist_creditsCompleted: boolean;
  finalRegistrationCompleted: boolean;
  jointCurriculumInterest: string;
}

export type StepId =
  | "start"
  | "step1"
  | "step2"
  | "step3"
  | "step4"
  | "step5"
  | "step6_10"
  | "step7"
  | "step8"
  | "step9_11"
  | "summary";

export interface Step {
  id: StepId;
  name: string;
  desc: string;
  number: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
}
