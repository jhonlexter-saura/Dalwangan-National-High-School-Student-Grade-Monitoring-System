import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, FileSpreadsheet, Cloud, ChevronDown, Check, ArrowLeft, SkipForward, Layers, List } from "lucide-react";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  getSubjectAssignments, getSubjectAssignmentsByTeacher, getAcademicPeriods,
  getActivitiesByAssignment, getScoresByActivity, saveScore,
  getAssignmentGradebook, getAssignmentGradebookStatus,
  finalizeSubjectGradebook, unlockSubjectGradebook,
  getGoogleIntegrationStatus, getGoogleConnectUrl, getAdminGoogleConnectUrl, saveReportToGoogleDrive,
} from "../services/schoolDataService";
import { blobToBase64, downloadBlob } from "../utils/googleFileData";

const CATEGORY_LABEL = {
  written_work: "Written Work",
  performance_task: "Performance Task",
  assessment: "Assessment",
};

const CATEGORY_COLORS = {
  written_work: "bg-blue-100 text-blue-800 border border-blue-200/60",
  performance_task: "bg-amber-100 text-amber-800 border border-amber-200/60",
  assessment: "bg-purple-100 text-purple-800 border border-purple-200/60",
};

// Shared with the Activities page so both screens use the same controls
const SELECT_CLASS =
  "h-10 w-full appearance-none rounded-lg border border-slate-200 bg-white pl-3 pr-9 text-sm text-slate-800 shadow-sm transition hover:border-slate-300 focus:border-[#000062] focus:outline-none focus:ring-2 focus:ring-[#000062]/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400";
const FILTER_LABEL_CLASS =
  "mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500";

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
const idOf = (student) => student._id || student.id;

// A score of 0 is a real score. Only null / undefined / "" count as ungraded.
const isGraded = (entry) =>
  entry != null && entry.score !== null && entry.score !== undefined && entry.score !== "";

// Surname first when the student record has lastName/firstName, otherwise by full name.
const compareStudents = (a, b) => {
  if (a.lastName && b.lastName) {
    return (
      collator.compare(a.lastName, b.lastName) ||
      collator.compare(a.firstName || "", b.firstName || "") ||
      collator.compare(a.name || "", b.name || "")
    );
  }
  return collator.compare(a.name || "", b.name || "");
};

const formatScore = (value) => String(Math.round(value * 100) / 100);

function validateScoreValue(value, maxScore) {
  if (value === "" || value === null || value === undefined) return "";
  const numericScore = Number(value);
  if (!Number.isFinite(numericScore)) return "Enter a valid score.";
  if (numericScore < 0) return "Score cannot be below 0.";
  if (/\.\d{3,}/.test(String(value))) return "Use up to 2 decimal places.";
  const maximum = Number(maxScore);
  if (!Number.isFinite(maximum)) return "The activity maximum score is unavailable.";
  if (numericScore > maximum) return `Score cannot exceed ${maximum}.`;
  return "";
}

const formatActivityOption = (activity) => {
  const category = String(activity.gradingCategory || "Activity")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
  const title = String(activity.title || "Untitled activity");
  return `${title.charAt(0).toUpperCase()}${title.slice(1)} · ${category} · ${activity.totalPoints} pts`;
};


export default function AssignmentScores({ admin = false }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [params, setParams] = useSearchParams();
  const [assignments, setAssignments] = useState([]);
  const [assignmentId, setAssignmentId] = useState(params.get("assignmentId") || "");
  const [periods, setPeriods] = useState([]);
  const [periodId, setPeriodId] = useState(params.get("periodId") || "");
  const [activities, setActivities] = useState([]);
  const [activityId, setActivityId] = useState(params.get("activityId") || "");
  const [scores, setScores] = useState({});
  const [savedScores, setSavedScores] = useState({});
  const [scoresState, setScoresState] = useState("idle"); // idle | loading | ready | error
  const [scoresReload, setScoresReload] = useState(0);
  const [scoreErrors, setScoreErrors] = useState({});
  const scoreInputRefs = useRef({});
  const [gradebook, setGradebook] = useState(null);
  const [tab, setTab] = useState(params.get("tab") || "scores");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [googleStatus, setGoogleStatus] = useState({ available: false, connected: false });
  const [exporting, setExporting] = useState("");

  // Score entry UI
  const [entryMode, setEntryMode] = useState(null); // "quick" | "table"; chosen when scores load
  const [ungradedOnly, setUngradedOnly] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const bulkRef = useRef(null);

  // Quick entry session
  const [skipped, setSkipped] = useState([]);
  const [history, setHistory] = useState([]);
  const [reopenId, setReopenId] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [quickError, setQuickError] = useState("");
  const [pendingSaves, setPendingSaves] = useState(0);
  const quickInputRef = useRef(null);
  const activityIdRef = useRef(activityId);
  activityIdRef.current = activityId;

  const assignment = assignments.find((item) => String(item._id) === String(assignmentId));
  const cls = assignment?.class || {};
  const requestedStudentId = params.get("studentId") || "";
  const visibleStudents = useMemo(
    () => [...(cls.students || [])]
      .filter((student) => !requestedStudentId || String(idOf(student)) === requestedStudentId)
      .sort(compareStudents),
    [cls.students, requestedStudentId],
  );
  const visibleGradeRows = (gradebook?.grades || []).filter((row) => !requestedStudentId || String(row.studentId) === requestedStudentId);
  const visibleActivities = useMemo(() => activities.filter((item) => String(item.academicPeriod?._id || item.academicPeriod || item.academicPeriodId) === String(periodId)), [activities, periodId]);
  const activeActivity = activities.find((item) => String(item._id) === String(activityId));
  const scoreErrorsForActivity = scoreErrors[activityId] || {};
  const maxPoints = activeActivity?.totalPoints;
  const changedStudentIds = useMemo(
    () => (cls.students || [])
      .filter((student) => {
        const id = idOf(student);
        return String(scores[id]?.score ?? "") !== String(savedScores[id]?.score ?? "");
      })
      .map((student) => idOf(student)),
    [cls.students, scores, savedScores],
  );
  const changedSet = useMemo(() => new Set(changedStudentIds.map(String)), [changedStudentIds]);

  const effectiveMode = entryMode || "table";
  const ungradedStudents = visibleStudents.filter((student) => !isGraded(savedScores[idOf(student)]));
  const totalCount = visibleStudents.length;
  const gradedCount = totalCount - ungradedStudents.length;
  const progressPct = totalCount ? Math.round((gradedCount / totalCount) * 100) : 0;
  const tableStudents = ungradedOnly ? ungradedStudents : visibleStudents;

  // Quick entry queue: ungraded students A to Z, skipped ones go to the back
  const queue = [
    ...ungradedStudents.filter((student) => !skipped.includes(idOf(student))),
    ...skipped.map((id) => ungradedStudents.find((student) => idOf(student) === id)).filter(Boolean),
  ];
  const reopenedStudent = reopenId ? visibleStudents.find((student) => idOf(student) === reopenId) : null;
  const currentStudent = reopenedStudent || queue[0] || null;
  const currentId = currentStudent ? idOf(currentStudent) : null;
  const isReopened = Boolean(reopenedStudent);
  const draftValue = currentId == null
    ? ""
    : (drafts[currentId] ?? (isReopened ? String(savedScores[currentId]?.score ?? "") : ""));
  const liveError = draftValue && !draftValue.endsWith(".") ? validateScoreValue(draftValue, maxPoints) : "";
  const quickMessage = quickError || liveError;
  const peeks = Math.min(2, queue.length - (isReopened ? 0 : 1));

  const gradedValues = visibleStudents
    .filter((student) => isGraded(savedScores[idOf(student)]))
    .map((student) => Number(savedScores[idOf(student)].score))
    .filter(Number.isFinite);
  const summaryStats = gradedValues.length
    ? {
        Average: gradedValues.reduce((sum, value) => sum + value, 0) / gradedValues.length,
        Highest: Math.max(...gradedValues),
        Lowest: Math.min(...gradedValues),
      }
    : null;
  const activityIndex = visibleActivities.findIndex((item) => String(item._id) === String(activityId));
  const nextActivity = activityIndex >= 0 ? visibleActivities[activityIndex + 1] : null;

  const confirmDiscardChanges = () => {
    if (!changedStudentIds.length) return true;
    if (!window.confirm("Discard unsaved score changes and continue?")) return false;
    discardChanges();
    return true;
  };

  const changeActivity = (nextActivityId) => {
    if (nextActivityId === activityId || !confirmDiscardChanges()) return;
    setActivityId(nextActivityId);
    setScores({});
    setSavedScores({});
    updateParam("activityId", nextActivityId);
  };

  const changeTab = (nextTab) => {
    if (nextTab === tab || (tab === "scores" && !confirmDiscardChanges())) return;
    setTab(nextTab);
  };

  const resetQuickSession = () => {
    setSkipped([]);
    setHistory([]);
    setReopenId(null);
    setDrafts({});
    setQuickError("");
  };

  const changeMode = (nextMode) => {
    if (nextMode === effectiveMode) return;
    if (effectiveMode === "table" && !confirmDiscardChanges()) return;
    resetQuickSession();
    setBulkOpen(false);
    setEntryMode(nextMode);
  };

  const updateVisibleScores = (getScore) => {
    setScores((current) => {
      const next = { ...current };
      for (const student of tableStudents) {
        const id = idOf(student);
        const score = getScore(current[id]?.score);
        if (score !== null) next[id] = { ...current[id], score };
      }
      return next;
    });
    setScoreErrors((current) => {
      const activityErrors = { ...(current[activityId] || {}) };
      for (const student of tableStudents) {
        activityErrors[idOf(student)] = "";
      }
      return { ...current, [activityId]: activityErrors };
    });
  };

  const moveScoreFocus = (event, index) => {
    if (!["Enter", "ArrowDown", "ArrowUp"].includes(event.key)) return;
    event.preventDefault();
    const offset = event.key === "ArrowUp" ? -1 : 1;
    const nextStudent = tableStudents[index + offset];
    if (nextStudent) {
      scoreInputRefs.current[idOf(nextStudent)]?.focus();
    }
  };

  // ── Quick entry actions ────────────────────────────────────

  const quickSubmit = async () => {
    if (!currentStudent || !activeActivity) return;
    const id = currentId;
    const studentName = currentStudent.name;
    const raw = draftValue.trim();
    if (raw === "") {
      setQuickError("Enter a score, or skip this student.");
      return;
    }
    const problem = validateScoreValue(raw, activeActivity.totalPoints);
    if (problem) {
      setQuickError(problem);
      return;
    }

    const actId = activityId;
    const previous = savedScores[id];
    const remarks = scores[id]?.remarks || previous?.remarks || "";
    const entry = { score: raw, remarks };

    // Advance right away; put the card back if the save fails
    setScores((old) => ({ ...old, [id]: entry }));
    setSavedScores((old) => ({ ...old, [id]: entry }));
    setHistory((old) => [...old.filter((item) => item !== id), id]);
    setSkipped((old) => old.filter((item) => item !== id));
    setDrafts((old) => { const next = { ...old }; delete next[id]; return next; });
    setReopenId(null);
    setQuickError("");
    setPendingSaves((count) => count + 1);

    try {
      await saveScore({ studentId: id, classId: cls._id, subjectAssignmentId: assignmentId, activityId: actId, score: Number(raw), remarks });
    } catch (error) {
      if (activityIdRef.current !== actId) {
        showToast(`The score for ${studentName} was not saved.`, "error");
        return;
      }
      const restore = (old) => {
        const next = { ...old };
        if (previous) next[id] = previous;
        else delete next[id];
        return next;
      };
      setScores(restore);
      setSavedScores(restore);
      setHistory((old) => old.filter((item) => item !== id));
      setDrafts((old) => ({ ...old, [id]: raw }));
      setReopenId(id);
      setQuickError(error.message || "Could not save this score. Try again.");
      showToast(`Could not save the score for ${studentName}.`, "error");
    } finally {
      setPendingSaves((count) => count - 1);
    }
  };

  const quickSkip = () => {
    if (!currentId || isReopened || queue.length < 2) return;
    setSkipped((old) => [...old.filter((item) => item !== currentId), currentId]);
    setQuickError("");
  };

  const quickBack = () => {
    if (!history.length) return;
    setReopenId(history[history.length - 1]);
    setHistory((old) => old.slice(0, -1));
    setQuickError("");
  };

  const quickCancelEdit = () => {
    const id = reopenId;
    setReopenId(null);
    setDrafts((old) => { const next = { ...old }; delete next[id]; return next; });
    setQuickError("");
  };

  // Focus the score field whenever a new card appears
  useEffect(() => {
    if (tab !== "scores" || effectiveMode !== "quick" || scoresState !== "ready") return;
    const input = quickInputRef.current;
    if (input) {
      input.focus();
      input.select();
    }
  }, [currentId, effectiveMode, tab, scoresState]);

  // Close the bulk actions menu on outside click or Escape
  useEffect(() => {
    if (!bulkOpen) return undefined;
    const onMouseDown = (event) => {
      if (bulkRef.current && !bulkRef.current.contains(event.target)) setBulkOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") setBulkOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [bulkOpen]);


  useEffect(() => {
    if (!user?._id) return;
    (admin ? getSubjectAssignments() : getSubjectAssignmentsByTeacher(user._id))
      .then((data) => {
        const list = data || []; setAssignments(list);
        const selected = list.find((item) => String(item._id) === String(params.get("assignmentId"))) || list.find((item) => String(item.class?._id) === String(params.get("classId"))) || list[0];
        setAssignmentId(selected?._id || "");
      }).catch((error) => showToast(error.message || "Unable to load assignments.", "error"))
      .finally(() => setLoading(false));
  }, [user?._id, admin, showToast]);

  useEffect(() => {
    if (!assignment?.class?.schoolYear) { setPeriods([]); setPeriodId(""); return; }
    getAcademicPeriods(assignment.class.schoolYear).then((data) => {
      const list = data || []; setPeriods(list);
      setPeriodId(list.find((item) => String(item._id) === String(params.get("periodId")))?._id || list.find((item) => item.status === "active")?._id || list[0]?._id || "");
    }).catch((error) => showToast(error.message || "Unable to load terms.", "error"));
  }, [assignmentId, assignment?.class?.schoolYear]);

  useEffect(() => {
    if (!assignmentId) { setActivities([]); setActivityId(""); return; }
    getActivitiesByAssignment(assignmentId).then((data) => {
      const list = data || []; setActivities(list);
      setActivityId(list.find((item) => String(item._id) === String(params.get("activityId")))?._id || "");
    }).catch((error) => showToast(error.message || "Unable to load activities.", "error"));
  }, [assignmentId]);

  useEffect(() => {
    let active = true;
    setSkipped([]);
    setHistory([]);
    setReopenId(null);
    setDrafts({});
    setQuickError("");
    setUngradedOnly(false);
    setBulkOpen(false);
    setEntryMode(null);
    if (!activityId) {
      setScores({});
      setSavedScores({});
      setScoresState("idle");
      return () => { active = false; };
    }
    setScoresState("loading");
    getScoresByActivity(activityId).then((list) => {
      if (!active) return;
      const map = {}; (list || []).forEach((item) => { const id = item.student?._id || item.student; map[id] = { score: item.score, remarks: item.remarks || "" }; });
      setScores(map);
      setSavedScores(map);
      // Open Quick entry when someone is still ungraded, the full table otherwise
      setEntryMode(visibleStudents.some((student) => !isGraded(map[idOf(student)])) ? "quick" : "table");
      setScoresState("ready");
    }).catch((error) => {
      if (!active) return;
      setScoresState("error");
      showToast(error.message || "Unable to load scores.", "error");
    });
    return () => { active = false; };
  }, [activityId, scoresReload]);

  const loadGradebook = useCallback(async () => {
    if (!assignmentId || !periodId) { setGradebook(null); return; }
    try { setBusy(true); const [grades, status] = await Promise.all([getAssignmentGradebook(assignmentId, periodId), getAssignmentGradebookStatus(assignmentId, periodId)]); setGradebook({ ...grades, ...status, grades: grades.grades || [] }); }
    catch (error) { showToast(error.message || "Unable to load subject grades.", "error"); setGradebook(null); }
    finally { setBusy(false); }
  }, [assignmentId, periodId, showToast]);
  useEffect(() => { if (tab === "gradebook") loadGradebook(); }, [tab, loadGradebook]);
  useEffect(() => { getGoogleIntegrationStatus().then(setGoogleStatus).catch(() => {}); }, []);

  const updateParam = (name, value) => { const next = new URLSearchParams(params); value ? next.set(name, value) : next.delete(name); setParams(next); };

  const saveScores = async () => {
    const activity = activeActivity;
    if (!activity || !assignment) return;
    const errors = {};
    for (const id of changedStudentIds) {
      const error = validateScoreValue(scores[id]?.score, activity.totalPoints);
      if (error) errors[id] = error;
    }
    if (Object.keys(errors).length) {
      setScoreErrors((old) => ({ ...old, [activityId]: errors }));
      showToast("Fix the invalid scores before saving.", "error");
      return;
    }
    try {
      setBusy(true);
      const committedScores = { ...scores };
      const nextSaved = { ...savedScores };
      const failed = [];
      // Only rows that changed are sent
      for (const id of changedStudentIds) {
        const raw = scores[id]?.score;
        if (raw === "" || raw === null || raw === undefined) {
          // Emptying a field never clears a saved score; it reverts to the saved value
          if (savedScores[id]) committedScores[id] = savedScores[id];
          else delete committedScores[id];
          continue;
        }
        try {
          await saveScore({ studentId: id, classId: cls._id, subjectAssignmentId: assignmentId, activityId, score: Number(raw), remarks: scores[id]?.remarks || "" });
          nextSaved[id] = { ...scores[id], score: raw };
        } catch {
          failed.push(id);
        }
      }
      setScores(committedScores);
      setSavedScores(nextSaved);
      setScoreErrors((old) => ({ ...old, [activityId]: {} }));
      if (failed.length) showToast(`${failed.length} ${failed.length === 1 ? "score was" : "scores were"} not saved. Your entries are still here. Press Save scores to try again.`, "error");
      else showToast("Scores saved.", "success");
    } catch (error) { showToast(error.message || "Unable to save scores.", "error"); }
    finally { setBusy(false); }
  };
  const discardChanges = () => {
    setScores(savedScores);
    setScoreErrors((old) => ({ ...old, [activityId]: {} }));
  };
  const finalize = async () => { try { setBusy(true); await finalizeSubjectGradebook(assignmentId, periodId); showToast("Subject grades finalized.", "success"); await loadGradebook(); } catch (error) { showToast(error.message || "Unable to finalize grades.", "error"); } finally { setBusy(false); } };
  const unlock = async () => { try { setBusy(true); await unlockSubjectGradebook(assignmentId, periodId); showToast("Subject grades unlocked.", "success"); await loadGradebook(); } catch (error) { showToast(error.message || "Unable to unlock grades.", "error"); } finally { setBusy(false); } };

  const exportRows = visibleGradeRows.map((row) => {
    const student = (cls.students || []).find((item) => String(item._id || item.id) === String(row.studentId));
    return [student?.studentId || "", student?.name || row.studentId, row.finalGrade ?? row.grade?.finalGrade ?? "—"];
  });
  const fileBaseName = `${cls.name || "class"}-${assignment?.subject || "subject"}-${periods.find((item) => String(item._id) === String(periodId))?.name || "gradebook"}`
    .replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
  const createGradebookXlsx = () => {
    const sheet = XLSX.utils.aoa_to_sheet([[`${cls.name} · ${assignment?.subject}`], [`${periods.find((item) => String(item._id) === String(periodId))?.name || ""} Gradebook`], [], ["Student ID", "Student", "Final Grade"], ...exportRows]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Gradebook");
    return XLSX.write(workbook, { bookType: "xlsx", type: "array" });
  };
  const createGradebookPdf = () => {
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    doc.setFontSize(16);
    doc.text(`${cls.name} · ${assignment?.subject}`, 40, 40);
    doc.setFontSize(10);
    doc.text(`${periods.find((item) => String(item._id) === String(periodId))?.name || ""} Gradebook`, 40, 58);
    autoTable(doc, {
      startY: 74,
      head: [["Student ID", "Student", "Final Grade"]],
      body: exportRows,
      theme: "grid",
      styles: { fontSize: 9, cellPadding: 6 },
      headStyles: { fillColor: [37, 99, 235] },
    });
    return doc.output("blob");
  };
  const downloadGradebookPdf = () => {
    if (!exportRows.length) return;
    setExporting("pdf");
    try {
      downloadBlob(createGradebookPdf(), `${fileBaseName}.pdf`);
      showToast("Gradebook PDF downloaded.", "success");
    } catch (error) { showToast(error.message || "Unable to export the gradebook.", "error"); }
    finally { setExporting(""); }
  };
  const downloadGradebookXlsx = () => {
    if (!exportRows.length) return;
    setExporting("xlsx");
    try {
      downloadBlob(new Blob([createGradebookXlsx()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${fileBaseName}.xlsx`);
      showToast("Gradebook Excel file downloaded.", "success");
    } catch (error) { showToast(error.message || "Unable to export the gradebook.", "error"); }
    finally { setExporting(""); }
  };
  const exportToGoogleSheets = async () => {
    try {
      setExporting("sheets");
      if (!googleStatus.connected) {
        if (!googleStatus.available) throw new Error("Google Drive is not configured yet. Please contact your administrator.");
        const returnTo = `${window.location.pathname}${window.location.search}`;
        const { authUrl } = await (admin ? getAdminGoogleConnectUrl(returnTo) : getGoogleConnectUrl(returnTo));
        window.location.assign(authUrl);
        return;
      }
      const result = await saveReportToGoogleDrive({
        fileName: `${fileBaseName}.xlsx`,
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        fileData: await blobToBase64(new Blob([createGradebookXlsx()])),
        reportType: "subject_gradebook",
        description: `${cls.name} · ${assignment?.subject} gradebook`,
        convertToGoogleSheet: true,
      });
      showToast(result.message || "Gradebook exported to Google Sheets.", "success");
      if (result.webViewLink) window.open(result.webViewLink, "_blank", "noopener,noreferrer");
    } catch (error) { showToast(error.message || "Unable to export to Google Sheets.", "error"); }
    finally { setExporting(""); }
  };

  if (loading) return <div className="p-8 text-center text-gray-500">Loading subject assignments...</div>;

  const ghostButton = "inline-flex h-11 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40";
  const saveStatus = effectiveMode === "quick"
    ? (pendingSaves > 0 ? "saving" : "saved")
    : (changedStudentIds.length ? "" : "saved");

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-bold text-gray-900">Scores &amp; Gradebook</h1>
        <p className="text-sm text-gray-500">Scores and finalization are isolated by class and subject.</p>
      </header>

      {!assignments.length ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-gray-500">No subject assignments are available.</div>
      ) : (
        <>
          {/* Filters */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className={`grid gap-3 ${tab === "scores" ? "sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(160px,0.7fr)_minmax(0,1.6fr)]" : "sm:grid-cols-[minmax(0,2fr)_minmax(200px,1fr)]"}`}>
              <label className="block min-w-0">
                <span className={FILTER_LABEL_CLASS}>Class and subject</span>
                <div className="relative">
                  <select
                    value={assignmentId}
                    onChange={(e) => {
                      if (!confirmDiscardChanges()) return;
                      const next = new URLSearchParams(params);
                      next.set("assignmentId", e.target.value);
                      next.delete("activityId");
                      setParams(next);
                      setAssignmentId(e.target.value);
                      setActivityId("");
                      setScores({});
                      setSavedScores({});
                    }}
                    className={SELECT_CLASS}
                  >
                    {assignments.map((item) => <option key={item._id} value={item._id}>{item.class?.name} · {item.class?.section} — {item.subject}</option>)}
                  </select>
                  <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                </div>
              </label>

              <label className="block min-w-0">
                <span className={FILTER_LABEL_CLASS}>Term</span>
                <div className="relative">
                  <select
                    value={periodId}
                    onChange={(e) => {
                      if (!confirmDiscardChanges()) return;
                      const next = new URLSearchParams(params);
                      e.target.value ? next.set("periodId", e.target.value) : next.delete("periodId");
                      next.delete("activityId");
                      setParams(next);
                      setPeriodId(e.target.value);
                      setActivityId("");
                      setScores({});
                      setSavedScores({});
                    }}
                    className={SELECT_CLASS}
                  >
                    <option value="">Select term</option>
                    {periods.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
                  </select>
                  <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                </div>
              </label>

              {tab === "scores" && (
                <label className="block min-w-0 sm:col-span-2 lg:col-span-1">
                  <span className={FILTER_LABEL_CLASS}>Activity</span>
                  <div className="relative">
                    <select
                      value={activityId}
                      onChange={(e) => changeActivity(e.target.value)}
                      disabled={!visibleActivities.length}
                      className={SELECT_CLASS}
                    >
                      <option value="">{visibleActivities.length ? "Select activity" : "No activities this term"}</option>
                      {visibleActivities.map((item) => <option key={item._id} value={item._id}>{formatActivityOption(item)}</option>)}
                    </select>
                    <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  </div>
                </label>
              )}
            </div>
          </section>

          {/* Tabs */}
          <nav aria-label="Scores sections" className="flex gap-1 border-b border-slate-200">
            {[["scores", "Score entry"], ["gradebook", "Gradebook"]].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => changeTab(key)}
                aria-current={tab === key ? "page" : undefined}
                className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition ${tab === key ? "border-[#000062] text-[#000062]" : "border-transparent text-slate-500 hover:text-slate-800"}`}
              >
                {label}
              </button>
            ))}
          </nav>

          {requestedStudentId && <p className="rounded-lg bg-blue-50 px-4 py-2 text-sm text-blue-800">Showing progress for {visibleStudents[0]?.name || "selected student"}.</p>}

          {tab === "scores" && (
            <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
              {!activityId || !activeActivity ? (
                <p className="m-4 rounded-xl border border-dashed border-slate-300 p-8 text-center text-slate-500">
                  {activityId ? "Loading activity..." : visibleActivities.length ? "Choose an activity to enter scores." : "No activities in this term yet. Add one on the Activities page first."}
                </p>
              ) : scoresState === "error" ? (
                <div className="p-8 text-center">
                  <p className="text-sm text-slate-600">Could not load the scores for this activity.</p>
                  <button type="button" onClick={() => setScoresReload((count) => count + 1)} className="mt-3 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Try again</button>
                </div>
              ) : scoresState !== "ready" ? (
                <p className="p-8 text-center text-sm text-slate-500">Loading scores…</p>
              ) : (
                <>
                  {/* Activity summary */}
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-slate-200 px-4 py-3">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <h2 className="truncate text-base font-semibold text-slate-900">{activeActivity.title}</h2>
                      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${CATEGORY_COLORS[activeActivity.gradingCategory] || "bg-gray-100 text-gray-700"}`}>
                        {CATEGORY_LABEL[activeActivity.gradingCategory] || String(activeActivity.gradingCategory || "").replaceAll("_", " ")}
                      </span>
                      <span className="text-sm text-slate-500">{activeActivity.totalPoints} points</span>
                    </div>
                    <div className="w-full sm:w-56">
                      <div className="flex items-baseline justify-between text-xs text-slate-600">
                        <span>{gradedCount} of {totalCount} graded</span>
                        <span className="tabular-nums">{progressPct}%</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuemin={0} aria-valuemax={totalCount} aria-valuenow={gradedCount} aria-label="Students graded">
                        <div className="h-full rounded-full bg-[#000062] transition-all" style={{ width: `${progressPct}%` }} />
                      </div>
                    </div>
                  </div>

                  {/* Mode toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div role="group" aria-label="Entry mode" className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                      {[["quick", "Quick entry", Layers], ["table", "All students", List]].map(([key, label, Icon]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => changeMode(key)}
                          aria-pressed={effectiveMode === key}
                          className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition ${effectiveMode === key ? "bg-white text-[#000062] shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
                        >
                          <Icon size={15} />
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      {saveStatus && (
                        <span role="status" className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
                          <span className={`h-2 w-2 rounded-full ${saveStatus === "saving" ? "bg-amber-500" : "bg-emerald-500"}`} />
                          {saveStatus === "saving" ? "Saving…" : "All changes saved"}
                        </span>
                      )}
                      {effectiveMode === "table" && (
                        <>
                          <button
                            type="button"
                            aria-pressed={ungradedOnly}
                            onClick={() => setUngradedOnly((value) => !value)}
                            className={`inline-flex h-9 items-center gap-2 rounded-full border px-3 text-sm font-medium transition ${ungradedOnly ? "border-[#000062] bg-[#000062]/5 text-[#000062]" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
                          >
                            Ungraded only
                            <span className="tabular-nums text-xs opacity-70">{ungradedStudents.length}</span>
                          </button>
                          <div className="relative" ref={bulkRef}>
                            <button
                              type="button"
                              aria-haspopup="menu"
                              aria-expanded={bulkOpen}
                              onClick={() => setBulkOpen((open) => !open)}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
                            >
                              Bulk actions
                              <ChevronDown size={14} className="text-slate-400" />
                            </button>
                            {bulkOpen && (
                              <div role="menu" className="absolute right-0 top-full z-30 mt-1 w-48 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                                <button role="menuitem" type="button" onClick={() => { updateVisibleScores((score) => score === "" || score === null || score === undefined ? "0" : null); setBulkOpen(false); }} className="block w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">Fill empty with 0</button>
                                <button role="menuitem" type="button" onClick={() => { updateVisibleScores(() => String(activeActivity.totalPoints)); setBulkOpen(false); }} className="block w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">Set all to max</button>
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  {effectiveMode === "quick" ? (
                    <div className="px-4 pb-8 pt-4">
                      <style>{`@media (prefers-reduced-motion: no-preference){.quick-card-in{animation:quickCardIn 160ms ease-out}}@keyframes quickCardIn{from{opacity:0;transform:translateY(8px) scale(.985)}to{opacity:1;transform:none}}`}</style>
                      {currentStudent ? (
                        <div className="mx-auto w-full max-w-md">
                          <p className="sr-only" aria-live="polite">{`${currentStudent.name}. ${queue.length} ${queue.length === 1 ? "student" : "students"} left.`}</p>
                          <div className="relative pb-6">
                            {peeks >= 2 && <div aria-hidden="true" className="absolute inset-x-6 bottom-0 top-4 rounded-2xl border border-slate-200 bg-slate-50" />}
                            {peeks >= 1 && <div aria-hidden="true" className="absolute inset-x-3 bottom-3 top-2 rounded-2xl border border-slate-200 bg-white" />}
                            <div key={currentId} className="quick-card-in relative z-10 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                              <div className="flex items-center justify-between text-xs text-slate-500">
                                <span>{queue.length} left</span>
                                {isReopened
                                  ? <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">Editing saved score</span>
                                  : skipped.includes(currentId) && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600">Skipped earlier</span>}
                              </div>
                              <h3 className="mt-3 text-2xl font-semibold leading-tight text-slate-900">{currentStudent.name}</h3>
                              <p className="mt-0.5 text-sm text-slate-500">{currentStudent.studentId}</p>

                              <div className="mt-6">
                                <label htmlFor="quick-score" className="mb-1.5 block text-sm font-medium text-slate-700">Score out of {maxPoints}</label>
                                <div className="flex items-center gap-3">
                                  <input
                                    id="quick-score"
                                    ref={quickInputRef}
                                    type="text"
                                    inputMode="decimal"
                                    autoComplete="off"
                                    value={draftValue}
                                    aria-invalid={Boolean(quickMessage)}
                                    aria-describedby={quickMessage ? "quick-score-error" : undefined}
                                    onChange={(event) => {
                                      const value = event.target.value.replace(",", ".");
                                      if (/^\d{0,4}(\.\d{0,2})?$/.test(value)) {
                                        setDrafts((old) => ({ ...old, [currentId]: value }));
                                        setQuickError("");
                                      }
                                    }}
                                    onKeyDown={(event) => {
                                      if (event.key === "Enter") {
                                        event.preventDefault();
                                        quickSubmit();
                                      } else if (event.key === "Escape") {
                                        event.preventDefault();
                                        if (isReopened) quickCancelEdit();
                                        else quickSkip();
                                      }
                                    }}
                                    className={`h-16 w-40 rounded-xl border-2 bg-white px-3 text-center text-3xl font-semibold tabular-nums text-slate-900 outline-none transition focus:ring-4 ${quickMessage ? "border-red-500 focus:ring-red-100" : "border-slate-200 focus:border-[#000062] focus:ring-[#000062]/15"}`}
                                  />
                                  <span className="text-xl tabular-nums text-slate-400">/ {maxPoints}</span>
                                </div>
                                <p id="quick-score-error" role="alert" className="mt-2 min-h-[1.25rem] text-sm font-medium text-red-600">{quickMessage}</p>
                              </div>

                              <div className="mt-4 flex items-center gap-2">
                                <button type="button" onClick={quickBack} disabled={!history.length} className={ghostButton}>
                                  <ArrowLeft size={16} />
                                  Back
                                </button>
                                {isReopened ? (
                                  <button type="button" onClick={quickCancelEdit} className={ghostButton}>Cancel</button>
                                ) : (
                                  <button type="button" onClick={quickSkip} disabled={queue.length < 2} className={ghostButton}>
                                    <SkipForward size={16} />
                                    Skip
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={quickSubmit}
                                  disabled={Boolean(liveError)}
                                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#000062] px-5 text-sm font-semibold text-white transition hover:bg-[#00004d] disabled:opacity-50"
                                >
                                  <Check size={16} />
                                  {isReopened ? "Save changes" : queue.length > 1 ? "Save & next" : "Save"}
                                </button>
                              </div>
                              <p className="mt-3 text-center text-xs text-slate-400">
                                {isReopened ? "Press Enter to save. Press Esc to cancel." : "Press Enter to save. Press Esc to skip."}
                              </p>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div role="status" className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
                          {totalCount === 0 ? (
                            <p className="text-sm text-slate-600">No students are enrolled in this class.</p>
                          ) : (
                            <>
                              <span className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-emerald-100 text-emerald-700"><Check size={20} /></span>
                              <h3 className="mt-3 text-lg font-semibold text-slate-900">{totalCount === 1 ? "1 student graded" : `All ${totalCount} students graded`}</h3>
                              {summaryStats && (
                                <dl className="mt-4 grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-slate-50 py-3">
                                  {Object.entries(summaryStats).map(([label, value]) => (
                                    <div key={label}>
                                      <dt className="text-xs text-slate-500">{label}</dt>
                                      <dd className="text-lg font-semibold tabular-nums text-slate-900">{formatScore(value)}<span className="text-sm font-normal text-slate-400"> / {maxPoints}</span></dd>
                                    </div>
                                  ))}
                                </dl>
                              )}
                              <div className="mt-5 flex flex-wrap justify-center gap-2">
                                {history.length > 0 && (
                                  <button type="button" onClick={quickBack} className={ghostButton}>
                                    <ArrowLeft size={16} />
                                    Back to last student
                                  </button>
                                )}
                                <button type="button" onClick={() => changeMode("table")} className={ghostButton}>Review scores</button>
                                {nextActivity && (
                                  <button type="button" onClick={() => changeActivity(String(nextActivity._id))} className="inline-flex h-11 items-center rounded-lg bg-[#000062] px-4 text-sm font-semibold text-white transition hover:bg-[#00004d]">Next activity</button>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[520px] text-sm">
                          <thead className="border-y border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                            <tr>
                              <th className="w-14 px-4 py-2.5">#</th>
                              <th className="px-4 py-2.5">Student</th>
                              <th className="w-64 px-4 py-2.5">Score</th>
                              <th className="w-40 px-4 py-2.5">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {tableStudents.length === 0 ? (
                              <tr><td colSpan={4} className="px-4 py-10 text-center text-slate-500">{totalCount === 0 ? "No students are enrolled in this class." : "Everyone is graded."}</td></tr>
                            ) : tableStudents.map((student, index) => {
                              const id = idOf(student);
                              const error = scoreErrorsForActivity[id];
                              const dirty = changedSet.has(String(id));
                              const graded = isGraded(savedScores[id]);
                              return (
                                <tr key={id} className="hover:bg-slate-50">
                                  <td className="px-4 py-2.5 tabular-nums text-slate-400">{index + 1}</td>
                                  <td className="px-4 py-2.5">
                                    <p className="font-medium text-slate-900">{student.name}</p>
                                    <p className="text-xs text-slate-500">{student.studentId}</p>
                                  </td>
                                  <td className="px-4 py-2.5">
                                    <div className="flex items-center gap-2">
                                      <input
                                        ref={(node) => { scoreInputRefs.current[id] = node; }}
                                        aria-label={`Score for ${student.name}`}
                                        aria-invalid={Boolean(error)}
                                        aria-describedby={error ? `score-error-${id}` : undefined}
                                        type="number"
                                        min="0"
                                        max={activeActivity.totalPoints}
                                        step="any"
                                        value={scores[id]?.score ?? ""}
                                        onFocus={(event) => event.target.select()}
                                        onWheel={(event) => event.currentTarget.blur()}
                                        onKeyDown={(event) => {
                                          if (["e", "E", "+", "-"].includes(event.key)) {
                                            event.preventDefault();
                                          }
                                          moveScoreFocus(event, index);
                                        }}
                                        onChange={(event) => {
                                          const value = event.target.value;
                                          setScores((old) => ({ ...old, [id]: { ...old[id], score: value } }));
                                          setScoreErrors((old) => old[activityId]?.[id]
                                            ? { ...old, [activityId]: { ...old[activityId], [id]: validateScoreValue(value, activeActivity.totalPoints) } }
                                            : old);
                                        }}
                                        onBlur={(event) => setScoreErrors((old) => ({
                                          ...old,
                                          [activityId]: { ...(old[activityId] || {}), [id]: validateScoreValue(event.target.value, activeActivity.totalPoints) },
                                        }))}
                                        className={`h-10 w-24 rounded-lg border px-3 text-right tabular-nums text-slate-900 outline-none transition focus:ring-2 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${error ? "border-red-500 focus:border-red-500 focus:ring-red-100" : "border-slate-200 focus:border-[#000062] focus:ring-[#000062]/15"}`}
                                      />
                                      <span className="text-sm tabular-nums text-slate-500">/ {activeActivity.totalPoints}</span>
                                    </div>
                                    {error && <p id={`score-error-${id}`} className="mt-1 text-xs font-medium text-red-600" role="alert">{error}</p>}
                                  </td>
                                  <td className="px-4 py-2.5">
                                    {dirty ? (
                                      <span className="inline-flex items-center gap-2 text-xs font-medium text-amber-700"><span className="h-2 w-2 rounded-full bg-amber-500" />Edited</span>
                                    ) : graded ? (
                                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700"><Check size={14} />Saved</span>
                                    ) : (
                                      <span className="inline-flex items-center gap-2 text-xs text-slate-500"><span className="h-2 w-2 rounded-full bg-slate-300" />Not graded</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      {changedStudentIds.length > 0 && (
                        <div className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-3 rounded-b-xl border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-4px_12px_rgba(15,23,42,0.08)] backdrop-blur">
                          <p className="text-sm font-medium text-slate-700">Unsaved changes for {changedStudentIds.length} {changedStudentIds.length === 1 ? "student" : "students"}</p>
                          <div className="flex gap-2">
                            <button type="button" disabled={busy} onClick={discardChanges} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">Discard</button>
                            <button type="button" disabled={busy} onClick={saveScores} className="rounded-lg bg-[#000062] px-5 py-2 text-sm font-medium text-white hover:bg-[#00004d] disabled:opacity-50">Save scores</button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </section>
          )}

          {tab === "gradebook" && <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">{cls.name} · {assignment?.subject}</h2><p className="text-sm text-gray-500">{periods.find((item)=>String(item._id)===String(periodId))?.name} · {gradebook?.finalized ? "Finalized" : "Not finalized"}</p></div><div className="flex flex-wrap gap-2">{!requestedStudentId && exportRows.length > 0 && <><button type="button" disabled={Boolean(exporting)} onClick={downloadGradebookPdf} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm disabled:opacity-50"><Download size={15} />{exporting === "pdf" ? "Exporting…" : "Export PDF"}</button><button type="button" disabled={Boolean(exporting)} onClick={downloadGradebookXlsx} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm disabled:opacity-50"><FileSpreadsheet size={15} />{exporting === "xlsx" ? "Exporting…" : "Export Excel"}</button>{googleStatus.available && <button type="button" disabled={Boolean(exporting)} onClick={exportToGoogleSheets} className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 disabled:opacity-50"><Cloud size={15} />{exporting === "sheets" ? "Exporting…" : googleStatus.connected ? "Google Sheets" : "Connect Google"}</button>}</>}{!requestedStudentId && !gradebook?.finalized && <button disabled={busy || !gradebook?.complete} onClick={finalize} className="rounded-lg bg-[#000062] px-4 py-2 text-sm text-white disabled:opacity-50">Finalize grades</button>}{admin && !requestedStudentId && gradebook?.finalized && <button disabled={busy} onClick={unlock} className="rounded-lg border px-4 py-2 text-sm">Unlock grades</button>}</div></div>{gradebook?.missingCategories?.length > 0 && <p className="text-sm text-amber-700">Add activities for: {gradebook.missingCategories.join(", ")}</p>}<div className="overflow-x-auto"><table className="w-full min-w-[500px]"><thead className="bg-gray-50"><tr><th className="p-3 text-left">Student</th><th className="p-3 text-left">Final grade</th></tr></thead><tbody className="divide-y">{visibleGradeRows.map((row) => { const student = (cls.students || []).find((item) => String(item._id || item.id) === String(row.studentId)); return <tr key={row.studentId}><td className="p-3">{student?.name || row.studentId}</td><td className="p-3">{row.finalGrade ?? row.grade?.finalGrade ?? "—"}</td></tr>; })}</tbody></table></div></section>}
        </>
      )}
    </div>
  );
}