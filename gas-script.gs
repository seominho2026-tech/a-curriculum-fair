/**
 * 구글 스프레드시트 상시 동기화용 Google Apps Script (GAS) 코드
 * 
 * [설치 및 배포 방법]
 * 1. 동기화할 구글 스프레드시트를 엽니다.
 * 2. 상단 메뉴에서 [확장 프로그램] > [Apps Script]를 클릭합니다.
 * 3. 기존 코드를 모두 삭제하고 본 코드를 전체 복사하여 붙여넣습니다.
 * 4. 상단의 '저장' 아이콘(디스크 모양)을 누릅니다.
 * 5. 우측 상단의 [배포] > [새 배포]를 클릭합니다.
 * 6. 유형 선택(톱니바퀴)에서 [웹앱]을 지정합니다.
 *    - 설명: 수강신청 상시 동기화 웹앱
 *    - 다음 사용자 권한으로 실행: 나 (교사 계정)
 *    - 액세스할 수 있는 사용자: 모든 사용자 (Anyone)  <-- 중요! 학생들이 로그인을 요구받지 않도록 '모든 사용자'로 지정해야 합니다.
 * 7. [배포]를 누른 뒤, 구글 계정 액세스 승인 창이 뜨면 권한을 부여합니다.
 * 8. 배포 완료 후 제공되는 [웹앱 URL]을 복사하여 앱의 관리자 페이지(상시 동기화 설정)에 등록하세요.
 */

function doPost(e) {
  var JSON_OUTPUT = function(obj) {
    return ContentService.createTextOutput(JSON.stringify(obj))
      .setMimeType(ContentService.MimeType.JSON);
  };

  try {
    if (!e || !e.postData || !e.postData.contents) {
      return JSON_OUTPUT({ success: false, error: "요청 데이터(Body)가 비어있습니다." });
    }

    var requestData = JSON.parse(e.postData.contents);
    var spreadsheetId = requestData.spreadsheetId || "18fymaJIaz4w0Ky-WluWE9oAHGqvZdvthbeXiM5Nel70";
    var sheetName = requestData.sheetName || "시트1";
    var data = requestData.data;

    if (!data) {
      return JSON_OUTPUT({ success: false, error: "data 객체가 포함되어 있지 않습니다." });
    }

    if (!data.studentId) {
      return JSON_OUTPUT({ success: false, error: "학번(studentId)이 필수적으로 필요합니다." });
    }

    var ss;
    try {
      ss = SpreadsheetApp.openById(spreadsheetId);
    } catch (ssErr) {
      return JSON_OUTPUT({ 
        success: false, 
        error: "스프레드시트를 열 수 없습니다. ID를 확인하거나 Apps Script가 있는 계정의 권한을 확인해 주세요. (에러: " + ssErr.toString() + ")" 
      });
    }

    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
    }

    var lastRow = sheet.getLastRow();
    
    // 시트가 완전히 비어있는 경우 헤더열 추가
    if (lastRow === 0) {
      var headers = [
        "학번", "이름", "흥미계열", "희망학과", "진로희망", "퀴즈점수", "전공과목", 
        "선배팁", "선생님상담", "모의신청", "상담예약", "체크_교사", "체크_학과", 
        "체크_내신", "체크_이수", "최종신청", "공동교육", "기록일시"
      ];
      sheet.appendRow(headers);
      lastRow = 1;
    }

    // 기록 일시 생성 (서울 표준시)
    var timestamp = Utilities.formatDate(new Date(), "Asia/Seoul", "yyyy-MM-dd HH:mm:ss");

    var rowValues = [
      data.studentId ? String(data.studentId).trim() : "",
      data.studentName ? String(data.studentName).trim() : "",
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

    // 중복 데이터 방지: 기존에 동일한 학번(A열)이 등록되어 있는지 검사
    var foundRowIndex = -1;
    if (lastRow > 1) {
      var colAValues = sheet.getRange(1, 1, lastRow, 1).getValues();
      var targetStudentId = String(data.studentId).trim();
      
      for (var i = 0; i < colAValues.length; i++) {
        if (String(colAValues[i][0]).trim() === targetStudentId) {
          foundRowIndex = i + 1; // 1-based index
          break;
        }
      }
    }

    if (foundRowIndex !== -1) {
      // 이미 존재하는 학번이면 해당 행 업데이트
      sheet.getRange(foundRowIndex, 1, 1, rowValues.length).setValues([rowValues]);
    } else {
      // 새로운 학번이면 행 맨 끝에 추가
      sheet.appendRow(rowValues);
    }

    return JSON_OUTPUT({ success: true, updatedRow: foundRowIndex !== -1 ? foundRowIndex : (lastRow + 1) });
  } catch (error) {
    return JSON_OUTPUT({ success: false, error: "서버 내부 오류: " + error.toString() });
  }
}

/**
 * 브라우저 CORS Preflight (OPTIONS) 요청 대응
 */
function doOptions(e) {
  return ContentService.createTextOutput("")
    .setMimeType(ContentService.MimeType.TEXT);
}
