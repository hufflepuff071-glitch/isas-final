import {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  useEffect,
  ReactNode,
} from "react";
import {
  users as seedUsers,
  attendance as seedAttendance,
  assignments as seedAssignments,
  events as seedEvents,
  rsvps as seedRsvps,
  roster,
  SUBJECTS,
  uid,
  User,
  Role,
  Attendance,
  AttendanceStatus,
  Assignment,
  ChecklistItem,
  EventItem,
  EventCategory,
  RSVP,
  CURRENT_DATE,
} from "../data/mockData";

export type Toast = {
  id: string;
  title: string;
  message?: string;
  tone: "success" | "warn" | "error" | "info";
};

interface AppState {
  // auth
  currentUser: User | null;
  login: (email: string, password: string, role: Role) => boolean;
  logout: () => void;

  // theme
  dark: boolean;
  toggleDark: () => void;

  // data
  attendance: Attendance[];
  assignments: Assignment[];
  events: EventItem[];
  rsvps: RSVP[];

  // attendance actions
  logAttendance: (subject: string, status: AttendanceStatus, studentID?: string) => void;
  setStudentStatus: (studentID: string, subject: string, status: AttendanceStatus) => void;
  attendancePercent: (studentID: string, subject?: string) => number;
  subjectStats: (studentID: string) => { subject: string; percent: number; present: number; total: number }[];
  classAverage: (subject: string, section?: string) => number;
  predictClassesNeeded: (studentID: string, subject: string, target?: number) => number;

  // assignment actions
  addAssignment: (a: Omit<Assignment, "assignmentID">) => void;
  updateAssignment: (id: string, patch: Partial<Assignment>) => void;
  deleteAssignment: (id: string) => void;
  toggleChecklist: (assignmentID: string, itemID: string) => void;
  addChecklistItem: (assignmentID: string, label: string) => void;

  // event actions
  addEvent: (e: Omit<EventItem, "eventID">) => void;
  updateEvent: (id: string, patch: Partial<EventItem>) => void;
  deleteEvent: (id: string) => void;
  toggleRsvp: (eventID: string, field: "attending" | "bookmarked") => void;
  getRsvp: (eventID: string) => RSVP | undefined;

  // toasts
  toasts: Toast[];
  pushToast: (t: Omit<Toast, "id">) => void;
  dismissToast: (id: string) => void;
}

const Ctx = createContext<AppState | null>(null);
export const useApp = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp must be used within AppProvider");
  return c;
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [dark, setDark] = useState(false);
  const [attendance, setAttendance] = useState<Attendance[]>(seedAttendance);
  const [assignments, setAssignments] = useState<Assignment[]>(seedAssignments);
  const [events, setEvents] = useState<EventItem[]>(seedEvents);
  const [rsvps, setRsvps] = useState<RSVP[]>(seedRsvps);
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  useEffect(() => {
    document.documentElement.setAttribute("data-role", currentUser?.role ?? "student");
  }, [currentUser]);

  const pushToast = useCallback((t: Omit<Toast, "id">) => {
    const id = uid("toast");
    setToasts((p) => [...p, { ...t, id }]);
    setTimeout(() => {
      setToasts((p) => p.filter((x) => x.id !== id));
    }, 3800);
  }, []);
  const dismissToast = useCallback((id: string) => {
    setToasts((p) => p.filter((x) => x.id !== id));
  }, []);

  const login = useCallback(
    (email: string, password: string, role: Role) => {
      const u = seedUsers.find(
        (x) => x.email.toLowerCase() === email.toLowerCase() && x.role === role
      );
      if (u && u.passwordHash === password) {
        setCurrentUser(u);
        return true;
      }
      return false;
    },
    []
  );
  const logout = useCallback(() => setCurrentUser(null), []);
  const toggleDark = useCallback(() => setDark((d) => !d), []);

  // ---------- attendance ----------
  const logAttendance = useCallback(
    (subject: string, status: AttendanceStatus, studentID = "s1") => {
      setAttendance((p) => [
        ...p,
        {
          attendanceID: uid("att"),
          studentID,
          subject,
          date: CURRENT_DATE.toISOString(),
          status,
          markedBy: studentID,
        },
      ]);
    },
    []
  );

  const setStudentStatus = useCallback(
    (studentID: string, subject: string, status: AttendanceStatus) => {
      const today = CURRENT_DATE.toDateString();
      setAttendance((p) => {
        const idx = p.findIndex(
          (a) =>
            a.studentID === studentID &&
            a.subject === subject &&
            new Date(a.date).toDateString() === today
        );
        if (idx >= 0) {
          const copy = [...p];
          copy[idx] = { ...copy[idx], status, markedBy: "t1" };
          return copy;
        }
        return [
          ...p,
          {
            attendanceID: uid("att"),
            studentID,
            subject,
            date: CURRENT_DATE.toISOString(),
            status,
            markedBy: "t1",
          },
        ];
      });
    },
    []
  );

  const attendancePercent = useCallback(
    (studentID: string, subject?: string) => {
      const recs = attendance.filter(
        (a) => a.studentID === studentID && (!subject || a.subject === subject)
      );
      if (!recs.length) return 100;
      const attended = recs.filter((a) => a.status !== "Absent").length;
      return Math.round((attended / recs.length) * 100);
    },
    [attendance]
  );

  const subjectStats = useCallback(
    (studentID: string) =>
      SUBJECTS.map((subject) => {
        const recs = attendance.filter(
          (a) => a.studentID === studentID && a.subject === subject
        );
        const present = recs.filter((a) => a.status !== "Absent").length;
        return {
          subject,
          total: recs.length,
          present,
          percent: recs.length ? Math.round((present / recs.length) * 100) : 100,
        };
      }),
    [attendance]
  );

  const classAverage = useCallback(
    (subject: string, section?: string) => {
      const ids = roster
        .filter((r) => !section || r.section === section)
        .map((r) => r.studentID);
      const percents = ids.map((id) => {
        const recs = attendance.filter(
          (a) => a.studentID === id && a.subject === subject
        );
        if (!recs.length) return 100;
        const present = recs.filter((a) => a.status !== "Absent").length;
        return (present / recs.length) * 100;
      });
      if (!percents.length) return 0;
      return Math.round(percents.reduce((s, x) => s + x, 0) / percents.length);
    },
    [attendance]
  );

  const predictClassesNeeded = useCallback(
    (studentID: string, subject: string, target = 75) => {
      const recs = attendance.filter(
        (a) => a.studentID === studentID && a.subject === subject
      );
      const total = recs.length;
      const present = recs.filter((a) => a.status !== "Absent").length;
      if (total === 0) return 0;
      if ((present / total) * 100 >= target) return 0;
      // solve (present + x) / (total + x) >= target/100
      let x = 0;
      while (((present + x) / (total + x)) * 100 < target && x < 200) x++;
      return x;
    },
    [attendance]
  );

  // ---------- assignments ----------
  const addAssignment = useCallback((a: Omit<Assignment, "assignmentID">) => {
    setAssignments((p) => [{ ...a, assignmentID: uid("as") }, ...p]);
  }, []);
  const updateAssignment = useCallback((id: string, patch: Partial<Assignment>) => {
    setAssignments((p) =>
      p.map((a) => (a.assignmentID === id ? { ...a, ...patch } : a))
    );
  }, []);
  const deleteAssignment = useCallback((id: string) => {
    setAssignments((p) => p.filter((a) => a.assignmentID !== id));
  }, []);
  const toggleChecklist = useCallback((assignmentID: string, itemID: string) => {
    setAssignments((p) =>
      p.map((a) =>
        a.assignmentID === assignmentID
          ? {
              ...a,
              checklist: a.checklist.map((c) =>
                c.itemID === itemID ? { ...c, done: !c.done } : c
              ),
            }
          : a
      )
    );
  }, []);
  const addChecklistItem = useCallback((assignmentID: string, label: string) => {
    setAssignments((p) =>
      p.map((a) =>
        a.assignmentID === assignmentID
          ? {
              ...a,
              checklist: [
                ...a.checklist,
                { itemID: uid("c"), label, done: false } as ChecklistItem,
              ],
            }
          : a
      )
    );
  }, []);

  // ---------- events ----------
  const addEvent = useCallback((e: Omit<EventItem, "eventID">) => {
    setEvents((p) => [{ ...e, eventID: uid("e") }, ...p]);
  }, []);
  const updateEvent = useCallback((id: string, patch: Partial<EventItem>) => {
    setEvents((p) => p.map((e) => (e.eventID === id ? { ...e, ...patch } : e)));
  }, []);
  const deleteEvent = useCallback((id: string) => {
    setEvents((p) => p.filter((e) => e.eventID !== id));
  }, []);

  const toggleRsvp = useCallback(
    (eventID: string, field: "attending" | "bookmarked") => {
      const userID = "s1";
      setRsvps((p) => {
        const existing = p.find((r) => r.eventID === eventID && r.userID === userID);
        if (existing) {
          return p.map((r) =>
            r === existing ? { ...r, [field]: !r[field] } : r
          );
        }
        return [
          ...p,
          {
            userID,
            eventID,
            attending: field === "attending",
            bookmarked: field === "bookmarked",
          },
        ];
      });
    },
    []
  );
  const getRsvp = useCallback(
    (eventID: string) => rsvps.find((r) => r.eventID === eventID && r.userID === "s1"),
    [rsvps]
  );

  const value = useMemo<AppState>(
    () => ({
      currentUser,
      login,
      logout,
      dark,
      toggleDark,
      attendance,
      assignments,
      events,
      rsvps,
      logAttendance,
      setStudentStatus,
      attendancePercent,
      subjectStats,
      classAverage,
      predictClassesNeeded,
      addAssignment,
      updateAssignment,
      deleteAssignment,
      toggleChecklist,
      addChecklistItem,
      addEvent,
      updateEvent,
      deleteEvent,
      toggleRsvp,
      getRsvp,
      toasts,
      pushToast,
      dismissToast,
    }),
    [
      currentUser, login, logout, dark, toggleDark, attendance, assignments,
      events, rsvps, logAttendance, setStudentStatus, attendancePercent,
      subjectStats, classAverage, predictClassesNeeded, addAssignment,
      updateAssignment, deleteAssignment, toggleChecklist, addChecklistItem,
      addEvent, updateEvent, deleteEvent, toggleRsvp, getRsvp, toasts,
      pushToast, dismissToast,
    ]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
