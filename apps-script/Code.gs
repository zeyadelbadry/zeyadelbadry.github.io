/**
 * موقع Mr/ Zeyad El-Badry — كود Google Apps Script
 * =================================================
 * الكود ده بيربط الموقع بشيتات جوجل:
 *   - شيت «حجوزات»: الحجوزات + أكواد الطلبة + آراء أولياء الأمور + إعدادات لوحة التحكم
 *   - شيت «نتائج الامتحانات»: درجة كل امتحان في تاب الصف بتاعه
 *   - شيت «الواجب»: درجة كل واجب في تاب الصف بتاعه
 *
 * الموقع بيبعت طلبات POST بصيغة JSON (Content-Type: text/plain عشان المتصفح ما يعملش مشاكل)
 * وكل رد بيكون JSON شكله { ok: true, ... } أو { ok: false, error: "سبب المشكلة بالعربي" }.
 *
 * الطلبات المتاحة (action):
 *   booking        حجز جديد -> بيولّد كود طالب 5 أرقام ويرجّعه
 *   verifyCode     التأكد من كود الطالب قبل دخول المنصة
 *   submitResult   تسجيل درجة امتحان أو واجب (kind: "exam" أو "homework")
 *   submitOpinion  إرسال رأي ولي أمر (بيستنى موافقة مستر زياد)
 *   listOpinions   الآراء المعتمدة بس (للعرض في الموقع)
 *   adminLogin     دخول لوحة التحكم بكلمة السر
 *   adminData      بيانات لوحة التحكم (طلبة + آراء + أحدث الدرجات)
 *   toggleCode     تشغيل / إيقاف كود طالب
 *   addStudent     إضافة طالب يدويًا من لوحة التحكم
 *   opinionDecision قبول / رفض رأي ولي أمر
 *
 * كلمة سر لوحة التحكم مش مكتوبة في الكود خالص؛ بتتكتب في تاب «إعدادات»
 * في شيت الحجوزات، وبعد أول دخول ناجح بتتحول تلقائيًا لصيغة مشفرة (SHA-256).
 */

// ====== أرقام الشيتات (IDs) ======
var BOOKINGS_SPREADSHEET_ID = '1h6URT_NUiYXYVSehpKezus4rDyWceHBhivigHZOPti8'; // حجوزات
var EXAMS_SPREADSHEET_ID = '1oHxuO6zaVn4rMYetQvOUYPFb2jSiYt41kyITWFjm54I'; // نتائج الامتحانات
var HOMEWORK_SPREADSHEET_ID = '1tWhgnQn1mKlfJEWVvJejl6fjVevmzkLKZOkKC9_qTQE'; // الواجب

var BOOKINGS_SHEET_NAME = 'Sheet1';
var OPINIONS_SHEET_NAME = 'آراء أولياء الأمور';
var SETTINGS_SHEET_NAME = 'إعدادات';
var PASSWORD_LABEL = 'كلمة سر لوحة التحكم';
var TIME_ZONE = 'Africa/Cairo';

var STATUS_ACTIVE = 'شغّال';
var STATUS_STOPPED = 'موقوف';
var OPINION_PENDING = 'مستني الموافقة';
var OPINION_APPROVED = 'معتمد';
var OPINION_REJECTED = 'مرفوض';

// الصفوف اللي الموقع بيشتغل عليها. اسم التاب في شيتات الامتحانات والواجب = label بالظبط.
var GRADES = [
  { key: 'primary3', stageKey: 'primary', stage: 'ابتدائي', number: 3, codeDigit: 3, label: 'الثالث الابتدائي' },
  { key: 'primary4', stageKey: 'primary', stage: 'ابتدائي', number: 4, codeDigit: 4, label: 'الرابع الابتدائي' },
  { key: 'primary5', stageKey: 'primary', stage: 'ابتدائي', number: 5, codeDigit: 5, label: 'الخامس الابتدائي' },
  { key: 'primary6', stageKey: 'primary', stage: 'ابتدائي', number: 6, codeDigit: 6, label: 'السادس الابتدائي' },
  { key: 'prep1', stageKey: 'prep', stage: 'إعدادي', number: 1, codeDigit: 7, label: 'الأول الإعدادي' },
  { key: 'prep2', stageKey: 'prep', stage: 'إعدادي', number: 2, codeDigit: 8, label: 'الثاني الإعدادي' },
  { key: 'prep3', stageKey: 'prep', stage: 'إعدادي', number: 3, codeDigit: 9, label: 'الثالث الإعدادي' }
];

// ====== مدخل الطلبات ======

function doGet(e) {
  try {
    var action = e && e.parameter ? String(e.parameter.action || '') : '';
    if (action === 'listOpinions') {
      return json_(listOpinions_({ limit: e.parameter.limit }));
    }
    return json_({
      ok: true,
      service: 'Mr/ Zeyad El-Badry site',
      message: 'الخدمة شغالة.',
      time: nowStr_()
    });
  } catch (err) {
    return errorJson_(err);
  }
}

function doPost(e) {
  try {
    var data = parseRequest_(e);
    var action = String(data.action || '').trim();
    switch (action) {
      case 'booking': return json_(booking_(data));
      case 'verifyCode': return json_(verifyCode_(data));
      case 'submitResult': return json_(submitResult_(data));
      case 'submitOpinion': return json_(submitOpinion_(data));
      case 'listOpinions': return json_(listOpinions_(data));
      case 'adminLogin': return json_(adminLogin_(data));
      case 'adminData': return json_(adminData_(data));
      case 'toggleCode': return json_(toggleCode_(data));
      case 'addStudent': return json_(addStudent_(data));
      case 'opinionDecision': return json_(opinionDecision_(data));
      default:
        fail_('الطلب ده مش معروف. اتأكد من اسم الطلب (action).', 'unknown_action');
    }
  } catch (err) {
    return errorJson_(err);
  }
}

function parseRequest_(e) {
  var raw = '';
  if (e && e.postData && e.postData.contents) raw = e.postData.contents;
  if (raw) {
    try {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (ignore) {
      fail_('البيانات اللي وصلت مش مفهومة. حاول تاني.', 'bad_json');
    }
  }
  if (e && e.parameter && e.parameter.action) return e.parameter;
  fail_('مفيش بيانات وصلت. حاول تاني.', 'empty_request');
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function errorJson_(err) {
  return json_({
    ok: false,
    error: err && err.message ? err.message : 'حصلت مشكلة غير متوقعة. حاول تاني بعد شوية.',
    code: err && err.code ? err.code : 'error'
  });
}

function fail_(message, code) {
  var err = new Error(message);
  err.code = code || 'error';
  throw err;
}

// ====== الحجز وأكواد الطلبة ======

function booking_(data) {
  return withLock_(function () {
    var result = createStudent_(data, true);
    result.ok = true;
    return result;
  });
}

function addStudent_(data) {
  checkAdminPassword_(data.password);
  return withLock_(function () {
    var result = createStudent_(data, false);
    result.ok = true;
    return result;
  });
}

/**
 * بيسجل طالب في شيت الحجوزات وبيولّد له كود 5 أرقام:
 * أول رقم هو رقم الصف بالترتيب: ابتدائي 3-6، وبعده إعدادي 7-9
 * (الأول الإعدادي 7، الثاني 8، الثالث 9)، وبعده 4 أرقام عشوائية،
 * والكود فريد مش بيتكرر مع أي طالب تاني.
 * لو نفس idempotencyKey اتبعت قبل كده، بيرجع نفس الكود من غير ما يسجل صف جديد
 * (عشان لو ولي الأمر ضغط إرسال مرتين أو النت قطع ورجع بعت تاني).
 */
function createStudent_(data, phoneRequired) {
  var name = clean_(firstOf_(data, ['studentName', 'name']), 100);
  if (name.length < 2) fail_('اكتب اسم الطالب كامل.', 'missing_name');

  var phoneRaw = firstOf_(data, ['parentPhone', 'phone', 'whatsapp', 'mobile']);
  var phone = '';
  if (phoneRaw || phoneRequired) {
    phone = normalizePhone_(phoneRaw);
    if (!phone) fail_('رقم موبايل ولي الأمر مش صحيح. اكتبه 11 رقم يبدأ بـ 01.', 'bad_phone');
  }

  var grade = parseGrade_(data.stage, firstOf_(data, ['grade', 'gradeKey', 'class']));
  if (!grade) fail_('اختار المرحلة والصف صح.', 'bad_grade');

  var address = clean_(data.address, 200);
  var notes = clean_(firstOf_(data, ['notes', 'note']), 500);
  var idempotencyKey = clean_(data.idempotencyKey, 200);

  var sheet = bookingsSheet_();
  var students = readStudents_(sheet);

  if (idempotencyKey) {
    for (var i = 0; i < students.length; i++) {
      if (students[i].idempotencyKey === idempotencyKey) {
        return {
          duplicate: true,
          code: students[i].code,
          name: students[i].name,
          stage: students[i].stage,
          grade: students[i].gradeKey,
          gradeLabel: students[i].gradeLabel,
          status: students[i].status,
          message: 'الحجز ده اتسجل قبل كده، وده كود الطالب.'
        };
      }
    }
  }

  var code = generateCode_(grade, students);
  appendRowText_(sheet, [
    nowStr_(), name, phone, grade.stage, grade.label,
    address, notes, code, STATUS_ACTIVE, idempotencyKey
  ]);

  return {
    duplicate: false,
    code: code,
    name: name,
    stage: grade.stage,
    grade: grade.key,
    gradeLabel: grade.label,
    status: STATUS_ACTIVE
  };
}

function generateCode_(grade, students) {
  var used = {};
  students.forEach(function (s) { if (s.code) used[s.code] = true; });
  for (var attempt = 0; attempt < 200; attempt++) {
    var suffix = '';
    for (var i = 0; i < 4; i++) suffix += String(Math.floor(Math.random() * 10));
    var code = String(grade.codeDigit) + suffix;
    if (!used[code]) return code;
  }
  fail_('مش قادرين نولّد كود جديد دلوقتي. حاول تاني بعد شوية.', 'code_generation_failed');
}

/**
 * التأكد من كود الطالب: لازم الكود يكون موجود، وبتاع نفس الصف اللي بيحاول يدخله،
 * وحالته «شغّال». لو موقوف بيرجع reason: "stopped"، ولو غلط reason: "invalid".
 */
function verifyCode_(data) {
  var code = normalizeCode_(data.code);
  var grade = parseGrade_(data.stage, firstOf_(data, ['grade', 'gradeKey', 'class']));
  if (!code || code.length !== 5) return { ok: false, reason: 'invalid', error: 'اكتب كود الطالب كامل: 5 أرقام بيبدأ برقم صفّك.' };
  if (!grade) return { ok: false, reason: 'invalid', error: 'اختار الصف الأول.' };

  var student = findStudentByCode_(readStudents_(bookingsSheet_()), code);
  if (!student || student.gradeKey !== grade.key) {
    return { ok: false, reason: 'invalid', error: 'الكود مش صحيح أو مش بتاع الصف ده. اتأكد من الكود وحاول تاني.' };
  }
  if (student.status !== STATUS_ACTIVE) {
    return { ok: false, reason: 'stopped', error: 'الكود ده موقوف. كلم مستر زياد عشان يفعّله.' };
  }
  return {
    ok: true,
    name: student.name,
    stage: student.stage,
    grade: student.gradeKey,
    gradeLabel: student.gradeLabel
  };
}

function toggleCode_(data) {
  checkAdminPassword_(data.password);
  var code = normalizeCode_(data.code);
  if (!code) fail_('اكتب كود الطالب.', 'missing_code');
  var wanted = clean_(firstOf_(data, ['status', 'action2', 'decision']), 30).toLowerCase();

  return withLock_(function () {
    var sheet = bookingsSheet_();
    var students = readStudents_(sheet);
    var student = findStudentByCode_(students, code);
    if (!student) fail_('مفيش طالب بالكود ده.', 'student_not_found');

    var newStatus;
    if (data.active === true) {
      newStatus = STATUS_ACTIVE;
    } else if (data.active === false) {
      newStatus = STATUS_STOPPED;
    } else if (wanted === 'toggle' || wanted === '') {
      newStatus = student.status === STATUS_ACTIVE ? STATUS_STOPPED : STATUS_ACTIVE;
    } else if (wanted === STATUS_ACTIVE || wanted === 'activate' || wanted === 'active' || wanted === 'on' || wanted === 'تشغيل') {
      newStatus = STATUS_ACTIVE;
    } else if (wanted === STATUS_STOPPED || wanted === 'stop' || wanted === 'stopped' || wanted === 'off' || wanted === 'إيقاف' || wanted === 'ايقاف') {
      newStatus = STATUS_STOPPED;
    } else {
      fail_('الحالة المطلوبة مش مفهومة. اكتب «شغّال» أو «موقوف».', 'bad_status');
    }

    sheet.getRange(student.row, 9).setValue(newStatus); // عمود I = الحالة
    return {
      ok: true,
      code: student.code,
      name: student.name,
      grade: student.gradeKey,
      gradeLabel: student.gradeLabel,
      status: newStatus
    };
  });
}

// ====== تسجيل درجات الامتحانات والواجب ======

/**
 * kind: "exam" أو "homework".
 * الكود بيتحقق منه من شيت الحجوزات، والدرجة بتتسجل في تاب صف الطالب نفسه
 * في شيت الامتحانات أو شيت الواجب حسب النوع.
 */
function submitResult_(data) {
  var kindRaw = clean_(data.kind, 20).toLowerCase();
  var kind = (kindRaw === 'exam' || kindRaw === 'امتحان') ? 'exam'
    : (kindRaw === 'homework' || kindRaw === 'واجب') ? 'homework' : '';
  if (!kind) fail_('نوع الدرجة مش معروف: امتحان ولا واجب؟', 'bad_kind');

  var code = normalizeCode_(data.code);
  if (!code) fail_('اكتب كود الطالب.', 'missing_code');

  var title = clean_(firstOf_(data, ['title', 'examName', 'homeworkTitle', 'name']), 200);
  if (!title) fail_(kind === 'exam' ? 'اكتب اسم الامتحان.' : 'اكتب عنوان الواجب.', 'missing_title');

  var score = toNumber_(data.score);
  var total = toNumber_(firstOf_(data, ['total', 'totalScore', 'maxScore']));
  if (score === null || total === null || total <= 0 || score < 0 || score > total) {
    fail_('الدرجة مش صحيحة. اتأكد من الدرجة والدرجة الكلية.', 'bad_score');
  }
  var percentValue = Math.round((score / total) * 1000) / 10;
  var percent = percentValue + '%';
  var notes = clean_(firstOf_(data, ['notes', 'note']), 500);
  var timeUsed = formatTimeUsed_(data);

  return withLock_(function () {
    var student = findStudentByCode_(readStudents_(bookingsSheet_()), code);
    if (!student) fail_('الكود مش صحيح. اتأكد من الكود وحاول تاني.', 'invalid_code');
    if (student.status !== STATUS_ACTIVE) fail_('الكود ده موقوف. كلم مستر زياد عشان يفعّله.', 'stopped_code');

    var grade = gradeByKey_(student.gradeKey);
    if (!grade) fail_('صف الطالب مش معروف في الشيت. كلم مستر زياد.', 'bad_student_grade');

    var suppliedGrade = parseGrade_(data.stage, firstOf_(data, ['grade', 'gradeKey', 'class']));
    if (suppliedGrade && suppliedGrade.key !== grade.key) {
      fail_('الكود ده مش بتاع الصف ده.', 'grade_mismatch');
    }

    var submittedAt = nowStr_();
    if (kind === 'exam') {
      var examDate = clean_(firstOf_(data, ['examDate', 'date']), 30) || todayStr_();
      var examSheet = gradeTab_(EXAMS_SPREADSHEET_ID, grade);
      // تاريخ الامتحان / تاريخ التسليم / اسم الطالب / كود الطالب / الصف / اسم الامتحان /
      // الدرجة / الدرجة الكلية / النسبة / الوقت المستغرق / ملاحظات
      appendRowText_(examSheet, [
        examDate, submittedAt, student.name, code, grade.label,
        title, score, total, percent, timeUsed, notes
      ]);
    } else {
      var homeworkDate = clean_(firstOf_(data, ['homeworkDate', 'date']), 30) || todayStr_();
      var deadline = clean_(firstOf_(data, ['deadline', 'dueDate']), 30);
      var status = clean_(data.status, 50);
      if (!status) {
        status = (deadline && deadline < todayStr_()) ? 'تم التسليم متأخر' : 'تم التسليم';
      }
      var homeworkSheet = gradeTab_(HOMEWORK_SPREADSHEET_ID, grade);
      // تاريخ الواجب / آخر معاد للتسليم / تاريخ التسليم / اسم الطالب / كود الطالب / الصف /
      // عنوان الواجب / الدرجة / الدرجة الكلية / الحالة / ملاحظات
      appendRowText_(homeworkSheet, [
        homeworkDate, deadline, submittedAt, student.name, code, grade.label,
        title, score, total, status, notes
      ]);
    }

    return {
      ok: true,
      kind: kind,
      name: student.name,
      grade: grade.key,
      gradeLabel: grade.label,
      title: title,
      score: score,
      total: total,
      percent: percent
    };
  });
}

function formatTimeUsed_(data) {
  var text = clean_(firstOf_(data, ['timeUsed', 'time', 'duration']), 50);
  if (text) return text;
  var seconds = toNumber_(firstOf_(data, ['durationSeconds', 'seconds']));
  if (seconds === null || seconds < 0) return '';
  seconds = Math.round(seconds);
  var minutes = Math.floor(seconds / 60);
  var rest = seconds % 60;
  return minutes + ':' + (rest < 10 ? '0' : '') + rest;
}

// ====== آراء أولياء الأمور ======

function submitOpinion_(data) {
  var opinion = clean_(firstOf_(data, ['opinion', 'text', 'message']), 1000);
  if (opinion.length < 2) fail_('اكتب رأيك الأول.', 'missing_opinion');

  var rating = toNumber_(firstOf_(data, ['rating', 'stars']));
  if (rating === null || rating < 1 || rating > 5) {
    fail_('اختار التقييم من نجمة لخمس نجوم.', 'bad_rating');
  }
  rating = Math.round(rating);

  var name = clean_(firstOf_(data, ['parentName', 'name']), 100) || 'ولي أمر';
  var grade = parseGrade_(data.stage, firstOf_(data, ['grade', 'gradeKey', 'class']));
  var gradeLabel = grade ? grade.label : clean_(data.grade, 50);

  return withLock_(function () {
    appendRowText_(opinionsSheet_(), [
      nowStr_(), name, gradeLabel, rating, opinion, OPINION_PENDING
    ]);
    return { ok: true, status: OPINION_PENDING, message: 'شكرًا! رأيك وصل وهيظهر بعد مراجعته.' };
  });
}

function listOpinions_(data) {
  var limit = toNumber_(data && data.limit);
  if (limit === null || limit <= 0) limit = 50;
  limit = Math.min(Math.round(limit), 100);

  var approved = readOpinions_().filter(function (o) { return o.status === OPINION_APPROVED; });
  approved.reverse(); // الأحدث الأول
  return {
    ok: true,
    opinions: approved.slice(0, limit).map(function (o) {
      return { date: o.date, name: o.name, grade: o.grade, rating: o.rating, opinion: o.opinion };
    })
  };
}

function opinionDecision_(data) {
  checkAdminPassword_(data.password);
  var row = toNumber_(data.row !== undefined ? data.row : data.id);
  if (row === null || row < 2) fail_('رقم صف الرأي مش صحيح.', 'bad_row');
  row = Math.round(row);

  var decision = clean_(firstOf_(data, ['decision', 'status']), 30).toLowerCase();
  var newStatus;
  if (decision === 'approve' || decision === 'approved' || decision === OPINION_APPROVED || decision === 'قبول' || decision === 'موافقة') {
    newStatus = OPINION_APPROVED;
  } else if (decision === 'delete' || decision === 'reject' || decision === 'rejected' || decision === OPINION_REJECTED || decision === 'رفض') {
    newStatus = OPINION_REJECTED;
  } else {
    fail_('القرار مش مفهوم: قبول ولا رفض؟', 'bad_decision');
  }

  return withLock_(function () {
    var sheet = opinionsSheet_();
    if (row > sheet.getLastRow()) fail_('الرأي ده مش موجود.', 'opinion_not_found');
    var opinionText = sheet.getRange(row, 5).getValue();
    if (!String(opinionText || '').trim()) fail_('الرأي ده مش موجود.', 'opinion_not_found');
    sheet.getRange(row, 6).setValue(newStatus); // عمود F = الحالة
    return { ok: true, row: row, status: newStatus };
  });
}

function readOpinions_() {
  var sheet = opinionsSheet_();
  var values = sheet.getDataRange().getValues();
  var opinions = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    var opinion = clean_(r[4], 1000);
    if (!opinion) continue;
    var rating = toNumber_(r[3]);
    opinions.push({
      row: i + 1,
      date: formatCellDate_(r[0]),
      name: clean_(r[1], 100) || 'ولي أمر',
      grade: clean_(r[2], 50),
      rating: rating === null ? 0 : rating,
      opinion: opinion,
      status: clean_(r[5], 50) || OPINION_PENDING
    });
  }
  return opinions;
}

// ====== لوحة التحكم ======

function adminLogin_(data) {
  checkAdminPassword_(data.password);
  return { ok: true, message: 'أهلًا بيك يا مستر زياد.' };
}

function adminData_(data) {
  checkAdminPassword_(data.password);

  var students = readStudents_(bookingsSheet_()).map(function (s) {
    return {
      row: s.row,
      date: s.date,
      name: s.name,
      phone: s.phone,
      stage: s.stage,
      grade: s.gradeKey,
      gradeLabel: s.gradeLabel,
      address: s.address,
      notes: s.notes,
      code: s.code,
      status: s.status
    };
  });

  var opinions = readOpinions_();
  var pending = opinions.filter(function (o) { return o.status === OPINION_PENDING; });
  var approved = opinions.filter(function (o) { return o.status === OPINION_APPROVED; });
  var rejected = opinions.filter(function (o) { return o.status === OPINION_REJECTED; });

  var examResults = readResults_(EXAMS_SPREADSHEET_ID, 'exam');
  var homeworkResults = readResults_(HOMEWORK_SPREADSHEET_ID, 'homework');
  var recentResults = examResults.concat(homeworkResults)
    .sort(function (a, b) { return a.submittedAt < b.submittedAt ? 1 : (a.submittedAt > b.submittedAt ? -1 : 0); })
    .slice(0, 30);

  return {
    ok: true,
    students: students,
    bookings: students,
    opinions: { pending: pending, approved: approved, rejected: rejected },
    recentResults: recentResults,
    recentExamResults: examResults.slice(0, 20),
    recentHomeworkResults: homeworkResults.slice(0, 20),
    counts: {
      students: students.length,
      activeStudents: students.filter(function (s) { return s.status === STATUS_ACTIVE; }).length,
      stoppedStudents: students.filter(function (s) { return s.status !== STATUS_ACTIVE; }).length,
      pendingOpinions: pending.length,
      approvedOpinions: approved.length
    }
  };
}

function readResults_(spreadsheetId, kind) {
  var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  var results = [];
  GRADES.forEach(function (grade) {
    var sheet = spreadsheet.getSheetByName(grade.label);
    if (!sheet || sheet.getLastRow() < 2) return;
    var values = sheet.getDataRange().getValues();
    for (var i = 1; i < values.length; i++) {
      var r = values[i];
      if (kind === 'exam') {
        if (!clean_(r[2], 100) && !clean_(r[5], 200)) continue;
        results.push({
          kind: 'exam',
          grade: grade.key,
          gradeLabel: grade.label,
          date: formatCellDate_(r[0]),
          submittedAt: formatCellDate_(r[1]),
          name: clean_(r[2], 100),
          code: normalizeCode_(r[3]),
          title: clean_(r[5], 200),
          score: toNumber_(r[6]),
          total: toNumber_(r[7]),
          percent: clean_(r[8], 20),
          timeUsed: clean_(r[9], 50),
          notes: clean_(r[10], 500)
        });
      } else {
        if (!clean_(r[3], 100) && !clean_(r[6], 200)) continue;
        results.push({
          kind: 'homework',
          grade: grade.key,
          gradeLabel: grade.label,
          date: formatCellDate_(r[0]),
          deadline: formatCellDate_(r[1]),
          submittedAt: formatCellDate_(r[2]),
          name: clean_(r[3], 100),
          code: normalizeCode_(r[4]),
          title: clean_(r[6], 200),
          score: toNumber_(r[7]),
          total: toNumber_(r[8]),
          status: clean_(r[9], 50),
          notes: clean_(r[10], 500)
        });
      }
    }
  });
  results.sort(function (a, b) { return a.submittedAt < b.submittedAt ? 1 : (a.submittedAt > b.submittedAt ? -1 : 0); });
  return results;
}

/**
 * كلمة سر لوحة التحكم بتتقرأ من تاب «إعدادات» في شيت الحجوزات:
 *   - لو الخلية فاضية: الدخول بيترفض وبيتقال إزاي تتظبط.
 *   - لو مكتوبة نص عادي وأول دخول بيها نجح: بتتحول فورًا لصيغة مشفرة sha256:...
 *   - بعد كده المقارنة بتحصل مع الصيغة المشفرة بس.
 * عشان تغيّر كلمة السر في أي وقت: اكتب الجديدة نص عادي مكان القديمة في نفس الخلية.
 */
function checkAdminPassword_(password) {
  password = String(password === null || password === undefined ? '' : password);
  if (!password) fail_('اكتب كلمة سر لوحة التحكم.', 'missing_password');

  var sheet = settingsSheet_();
  var values = sheet.getDataRange().getValues();
  var rowIndex = -1;
  var stored = '';
  for (var i = 0; i < values.length; i++) {
    if (clean_(values[i][0], 100) === PASSWORD_LABEL) {
      rowIndex = i + 1;
      stored = String(values[i][1] === null || values[i][1] === undefined ? '' : values[i][1]).trim();
      break;
    }
  }

  if (rowIndex === -1 || !stored) {
    fail_(
      'كلمة سر لوحة التحكم لسه ما اتظبطتش. افتح شيت «حجوزات»، روح تاب «إعدادات»، ' +
      'واكتب كلمة السر في الخلية اللي جنب «' + PASSWORD_LABEL + '» في عمود «القيمة»، وبعدين جرّب تدخل تاني.',
      'password_not_set'
    );
  }

  if (stored.indexOf('sha256:') === 0) {
    if (!safeEqual_(sha256Hex_(password), stored.substring(7))) {
      fail_('كلمة السر مش صحيحة.', 'wrong_password');
    }
    return true;
  }

  // أول دخول ناجح بكلمة السر المكتوبة نص عادي: نحوّلها لصيغة مشفرة على طول.
  if (!safeEqual_(password, stored)) {
    fail_('كلمة السر مش صحيحة.', 'wrong_password');
  }
  sheet.getRange(rowIndex, 2).setValue('sha256:' + sha256Hex_(password));
  return true;
}

function sha256Hex_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return hex;
}

function safeEqual_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ====== قراءة الطلبة من شيت الحجوزات ======
// الأعمدة: A تاريخ الحجز / B اسم الطالب / C رقم ولي الامر / D المرحلة / E الصف /
//          F العنوان / G ملاحظات / H كود الطالب / I الحالة / J مفتاح منع التكرار

function readStudents_(sheet) {
  var values = sheet.getDataRange().getValues();
  var students = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    var name = clean_(r[1], 100);
    var code = normalizeCode_(r[7]);
    if (!name && !code) continue;
    var grade = parseGrade_(r[3], r[4]);
    students.push({
      row: i + 1,
      date: formatCellDate_(r[0]),
      name: name,
      phone: clean_(r[2], 30),
      stage: grade ? grade.stage : clean_(r[3], 30),
      gradeKey: grade ? grade.key : '',
      gradeLabel: grade ? grade.label : clean_(r[4], 50),
      address: clean_(r[5], 200),
      notes: clean_(r[6], 500),
      code: code,
      status: clean_(r[8], 30) || STATUS_ACTIVE,
      idempotencyKey: clean_(r[9], 200)
    });
  }
  return students;
}

function findStudentByCode_(students, code) {
  for (var i = 0; i < students.length; i++) {
    if (students[i].code && students[i].code === code) return students[i];
  }
  return null;
}

// ====== الوصول للشيتات والتأكد إن التابات موجودة ======

function bookingsSheet_() {
  var spreadsheet = SpreadsheetApp.openById(BOOKINGS_SPREADSHEET_ID);
  var sheet = spreadsheet.getSheetByName(BOOKINGS_SHEET_NAME) || spreadsheet.getSheets()[0];
  ensureHeaders_(sheet, [
    'تاريخ الحجز', 'اسم الطالب', 'رقم ولي الامر', 'المرحلة', 'الصف ',
    'العنوان', 'ملاحظات', 'كود الطالب', 'الحالة', 'مفتاح منع التكرار'
  ]);
  return sheet;
}

function opinionsSheet_() {
  var spreadsheet = SpreadsheetApp.openById(BOOKINGS_SPREADSHEET_ID);
  var sheet = spreadsheet.getSheetByName(OPINIONS_SHEET_NAME);
  if (!sheet) sheet = spreadsheet.insertSheet(OPINIONS_SHEET_NAME);
  ensureHeaders_(sheet, ['التاريخ', 'اسم ولي الأمر', 'الصف', 'التقييم', 'الرأي', 'الحالة']);
  return sheet;
}

function settingsSheet_() {
  var spreadsheet = SpreadsheetApp.openById(BOOKINGS_SPREADSHEET_ID);
  var sheet = spreadsheet.getSheetByName(SETTINGS_SHEET_NAME);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(SETTINGS_SHEET_NAME);
    sheet.getRange(1, 1, 2, 3).setValues([
      ['الإعداد', 'القيمة', 'تعليمات'],
      [PASSWORD_LABEL, '', 'اكتب كلمة السر في الخلية اللي جنب «' + PASSWORD_LABEL + '» (عمود القيمة). بعد أول دخول ناجح هتتحول تلقائيًا لصيغة مشفرة. متشاركش كلمة السر مع أي حد.']
    ]);
  }
  return sheet;
}

function gradeTab_(spreadsheetId, grade) {
  var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  var sheet = spreadsheet.getSheetByName(grade.label);
  if (!sheet) sheet = spreadsheet.insertSheet(grade.label);
  return sheet;
}

// بيكتب العناوين الناقصة بس في أول صف، من غير ما يلمس أي عنوان موجود.
function ensureHeaders_(sheet, headers) {
  var range = sheet.getRange(1, 1, 1, headers.length);
  var current = range.getValues()[0];
  var changed = false;
  for (var i = 0; i < headers.length; i++) {
    if (!String(current[i] === null || current[i] === undefined ? '' : current[i]).trim()) {
      current[i] = headers[i];
      changed = true;
    }
  }
  if (changed) range.setValues([current]);
}

// بيضيف صف جديد وبيخلي كل خلاياه نص، عشان رقم الموبايل ما يفقدش الصفر اللي في أوله
// وأي نص يبدأ بـ = ما يتحولش لمعادلة في الشيت.
function appendRowText_(sheet, row) {
  var nextRow = sheet.getLastRow() + 1;
  var range = sheet.getRange(nextRow, 1, 1, row.length);
  range.setNumberFormat('@');
  range.setValues([row.map(function (value) {
    return typeof value === 'string' ? sanitizeCell_(value) : value;
  })]);
}

function sanitizeCell_(text) {
  if (/^[=+\-@]/.test(text)) return "'" + text;
  return text;
}

// ====== أدوات مساعدة ======

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function firstOf_(data, keys) {
  for (var i = 0; i < keys.length; i++) {
    var value = data ? data[keys[i]] : undefined;
    if (value !== undefined && value !== null && String(value).trim() !== '') return value;
  }
  return '';
}

function clean_(value, maxLength) {
  if (value === null || value === undefined) return '';
  var text = String(value).replace(/\s+/g, ' ').trim();
  if (maxLength && text.length > maxLength) text = text.substring(0, maxLength);
  return text;
}

// تحويل الأرقام العربية (٠١٢٣) والفارسية (۰۱۲۳) لأرقام إنجليزية.
function westernDigits_(text) {
  return String(text === null || text === undefined ? '' : text)
    .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
    .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
}

function toNumber_(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return isNaN(value) ? null : value;
  var text = westernDigits_(value).replace(/[%٪,،\s]/g, '');
  if (!text) return null;
  var number = Number(text);
  return isNaN(number) ? null : number;
}

function normalizeCode_(value) {
  return westernDigits_(value).replace(/[^0-9]/g, '');
}

/**
 * رقم موبايل مصري: 11 رقم يبدأ بـ 010 أو 011 أو 012 أو 015.
 * بيقبل الصيغ الدولية +20 و0020 و20 وبيحوّلها للصيغة المحلية.
 * بيرجع الرقم النضيف أو '' لو مش صحيح.
 */
function normalizePhone_(value) {
  var digits = westernDigits_(value).replace(/[^0-9]/g, '');
  if (digits.indexOf('0020') === 0) digits = digits.substring(4);
  else if (digits.indexOf('20') === 0 && digits.length === 12) digits = digits.substring(2);
  if (digits.length === 10 && digits.charAt(0) === '1') digits = '0' + digits;
  return /^01[0125][0-9]{8}$/.test(digits) ? digits : '';
}

/**
 * فهم الصف من أي صيغة الموقع أو الشيت ممكن يبعتها:
 *   "primary3" / "prep1" / "الثالث الابتدائي" / مرحلة "ابتدائي" + صف 3 أو "الثالث"
 * بيرجع عنصر من GRADES أو null لو مش مفهوم.
 */
function parseGrade_(stageRaw, gradeRaw) {
  var stageText = normalizeArabic_(stageRaw);
  var gradeText = normalizeArabic_(gradeRaw);
  var combined = (stageText + ' ' + gradeText).trim();
  if (!combined) return null;

  var keyMatch = combined.match(/(primary|prep)\s*[-_]?\s*([1-6])/);
  if (keyMatch) return findGrade_(keyMatch[1], Number(keyMatch[2]));

  var stageKey = '';
  if (combined.indexOf('ابتد') !== -1 || combined.indexOf('primary') !== -1) stageKey = 'primary';
  else if (combined.indexOf('اعداد') !== -1 || combined.indexOf('prep') !== -1) stageKey = 'prep';

  var number = null;
  var digitMatch = westernDigits_(combined).match(/[1-6]/);
  if (digitMatch) number = Number(digitMatch[0]);
  else if (combined.indexOf('سادس') !== -1) number = 6;
  else if (combined.indexOf('خامس') !== -1) number = 5;
  else if (combined.indexOf('رابع') !== -1) number = 4;
  else if (combined.indexOf('ثالث') !== -1) number = 3;
  else if (combined.indexOf('ثاني') !== -1) number = 2;
  else if (combined.indexOf('اول') !== -1) number = 1;

  if (number === null) return null;
  if (!stageKey) {
    // من غير مرحلة: 4 و5 و6 ابتدائي أكيد، و1 و2 إعدادي أكيد، و3 محتاجة المرحلة.
    if (number >= 4) stageKey = 'primary';
    else if (number <= 2) stageKey = 'prep';
    else return null;
  }
  return findGrade_(stageKey, number);
}

function findGrade_(stageKey, number) {
  for (var i = 0; i < GRADES.length; i++) {
    if (GRADES[i].stageKey === stageKey && GRADES[i].number === number) return GRADES[i];
  }
  return null;
}

function gradeByKey_(key) {
  for (var i = 0; i < GRADES.length; i++) {
    if (GRADES[i].key === key) return GRADES[i];
  }
  return null;
}

function normalizeArabic_(value) {
  return String(value === null || value === undefined ? '' : value)
    .toLowerCase()
    .replace(/[إأآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function nowStr_() {
  return Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd HH:mm:ss');
}

function todayStr_() {
  return Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd');
}

function formatCellDate_(value) {
  if (value === null || value === undefined || value === '') return '';
  if (Object.prototype.toString.call(value) === '[object Date]') {
    return Utilities.formatDate(value, TIME_ZONE, 'yyyy-MM-dd HH:mm:ss');
  }
  return clean_(value, 30);
}
