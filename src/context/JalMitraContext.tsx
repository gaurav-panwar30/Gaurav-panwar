import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  AiCategorySuggestion,
  AiDuplicateHint,
  AiPhotoCheckResult,
  AiTranslationResult,
  AppNotification,
  Complaint,
  ComplaintCategory,
  JalMitraStoreState,
  Language,
  OfflineSubmissionRecord,
  PriorityAssessment,
  PriorityLevel,
  Role,
  UserAccount,
  WaterPoint,
  WaterPointStatus,
  WaterPointType,
  WaterQualityRecord,
  WaterQualityStatus,
  WorkflowStatus,
} from '../types/jalmitra';
import { createSeedState, DEMO_USERS, DEPARTMENTS } from '../data/seedData';
import {
  assessWaterPointPriority,
  isComplaintActive,
  isComplaintOverdue,
  sortAssessments,
} from '../utils/priorityEngine';
import { transitionComplaintStatus } from '../utils/workflow';
import { evaluateSuspiciousFlags } from '../utils/evidence';
import { findDuplicateCandidates } from '../utils/duplicateDetection';
import {
  clearOfflineDb,
  listOfflineSubmissions,
  saveOfflineSubmission,
  updateOfflineSubmissionState,
} from '../utils/offlineQueue';
import { auth, signInWithGoogle, signOutFirebase } from '../firebase';
import {
  checkCloudSeeded,
  cloudAddQualityRecord,
  cloudApplyTransition,
  cloudCommitNewComplaint,
  cloudCreateWaterPoint,
  cloudMarkNotificationRead,
  cloudSaveTranslation,
  cloudSupportExistingComplaint,
  cloudUpdatePriorityOverride,
  cloudUpdateWaterPoint,
  seedCloudDemoData,
  subscribeVillageCollections,
  syncUserProfileDoc,
} from '../services/firestoreSync';

const STORAGE_KEY = 'jaldristhi_store_v2';
const PORTAL_SESSION_KEY = 'jaldristhi_portal_uid';
const LEGACY_PORTAL_SESSION_KEY = 'jalmitra_portal_uid';
const DAY_MS = 24 * 60 * 60 * 1000;

function loadInitialState(): JalMitraStoreState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as JalMitraStoreState;
      if (
        parsed &&
        parsed.version >= 2 &&
        Array.isArray(parsed.waterPoints) &&
        Array.isArray(parsed.complaints)
      ) {
        return parsed;
      }
    }
  } catch {
    // fall back to fresh v2 seed
  }
  return createSeedState(Date.now());
}

function loadPortalSessionUserId(): string | null {
  try {
    const id =
      localStorage.getItem(PORTAL_SESSION_KEY) ||
      localStorage.getItem(LEGACY_PORTAL_SESSION_KEY);
    if (id && DEMO_USERS.some((u) => u.id === id)) {
      return id;
    }
  } catch {
    // ignore
  }
  return null;
}

export interface NewComplaintInput {
  submissionId: string;
  waterPointId: string;
  category: ComplaintCategory;
  description: string;
  villagerName?: string;
  photoDataUrl?: string;
  photoHash?: string;
  gps?: { lat: number; lng: number };
  aiResults?: {
    photoCheck?: AiPhotoCheckResult;
    categorySuggestion?: AiCategorySuggestion;
    duplicateHint?: AiDuplicateHint;
  };
}

export interface NewWaterPointInput {
  name: string;
  nameHi: string;
  type: WaterPointType;
  ward: string;
  landmark: string;
  lat: number;
  lng: number;
  alternativeSource: 'unknown' | 'none' | 'available';
  peopleServed: number | null;
}

export interface NewQualityInput {
  waterPointId: string;
  pH?: number;
  tds?: number;
  turbidity?: number;
  fluoride?: number;
  bacterialResult?: 'Pass' | 'Fail' | 'Pending';
  method: string;
  status: WaterQualityStatus;
  notes?: string;
}

interface JalMitraContextValue {
  state: JalMitraStoreState;
  currentUser: UserAccount;
  portalAuthenticated: boolean;
  firebaseUser: User | null;
  authReady: boolean;
  cloudConnected: boolean;
  cloudSeeded: boolean;
  cloudBusy: boolean;
  cloudError: string | null;

  isOnline: boolean;
  offlineQueue: OfflineSubmissionRecord[];
  syncBanner: string | null;
  now: () => number;
  currentTime: number;
  priorityMap: Record<string, PriorityAssessment>;
  sortedAssessments: PriorityAssessment[];
  unreadNotificationCount: number;
  visibleNotifications: AppNotification[];

  loginWithCredentials: (
    loginId: string,
    password: string
  ) => { ok: true; user: UserAccount } | { ok: false; error: string };
  logoutPortal: () => void;
  connectCloudDatabase: () => Promise<{ ok: true } | { ok: false; error: string }>;
  disconnectCloudDatabase: () => Promise<void>;
  syncSeedToCloud: (overwrite?: boolean) => Promise<void>;

  switchUser: (userId: string) => void;
  setLanguage: (lang: Language) => void;
  setSimulateOffline: (sim: boolean) => void;
  advanceClockDays: (days: number) => void;
  resetClock: () => void;
  resetDemoData: () => Promise<void>;

  registerWaterPoint: (input: NewWaterPointInput) => WaterPoint;
  updateWaterPointDetails: (
    wpId: string,
    patch: Partial<Pick<WaterPoint, 'status' | 'alternativeSource' | 'peopleServed'>>
  ) => void;

  submitComplaint: (
    input: NewComplaintInput
  ) => Promise<
    | { ok: true; mode: 'online'; complaint: Complaint }
    | { ok: true; mode: 'offline'; record: OfflineSubmissionRecord }
  >;
  supportExistingComplaint: (
    complaintId: string,
    note: string
  ) => { ok: true } | { ok: false; error: string };
  syncOfflineQueue: () => Promise<void>;

  performTransition: (params: {
    complaintId: string;
    toStatus: WorkflowStatus;
    actionLabel: string;
    note?: string;
    rejectionReason?: string;
    duplicateOfId?: string;
    assignedDepartmentId?: string;
    assignedWorkerName?: string;
    targetDate?: number;
    adminInstructions?: string;
    partsReplaced?: string[];
    completionReport?: string;
    completionPhotoDataUrl?: string;
  }) => { ok: true } | { ok: false; error: string };

  performTransitionChain: (
    complaintId: string,
    steps: Array<{
      toStatus: WorkflowStatus;
      actionLabel: string;
      note?: string;
      rejectionReason?: string;
      duplicateOfId?: string;
      assignedDepartmentId?: string;
      assignedWorkerName?: string;
      targetDate?: number;
      adminInstructions?: string;
      partsReplaced?: string[];
      completionReport?: string;
      completionPhotoDataUrl?: string;
    }>
  ) => { ok: true } | { ok: false; error: string };

  requestMoreInformation: (
    complaintId: string,
    note: string
  ) => { ok: true } | { ok: false; error: string };

  overridePriority: (
    complaintId: string,
    level: PriorityLevel,
    reason: string
  ) => { ok: true } | { ok: false; error: string };

  clearPriorityOverride: (complaintId: string) => void;

  saveComplaintTranslation: (
    complaintId: string,
    translation: AiTranslationResult
  ) => void;

  addQualityRecord: (input: NewQualityInput) => { ok: true } | { ok: false; error: string };

  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
}

const JalMitraContext = createContext<JalMitraContextValue | null>(null);

export const JalMitraProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<JalMitraStoreState>(loadInitialState);
  const [portalUserId, setPortalUserId] = useState<string | null>(loadPortalSessionUserId);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudSeeded, setCloudSeeded] = useState(false);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);

  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineQueue, setOfflineQueue] = useState<OfflineSubmissionRecord[]>([]);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);

  const isOnline = browserOnline && !state.simulateOffline;
  const portalAuthenticated = Boolean(portalUserId);
  const cloudConnected = Boolean(authReady && firebaseUser && firebaseUser.emailVerified);

  const currentUser = useMemo(
    () =>
      DEMO_USERS.find((u) => u.id === (portalUserId || state.currentUserId)) ||
      DEMO_USERS[0],
    [portalUserId, state.currentUserId]
  );

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Sync user profile doc when Firebase auth or active portal changes
  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified) return;
    void syncUserProfileDoc(firebaseUser, currentUser.id, currentUser.role).catch((err) => {
      setCloudError(err instanceof Error ? err.message : 'Profile sync error');
    });
  }, [authReady, firebaseUser, currentUser.id, currentUser.role]);

  // Attach live Firestore listeners once verified signed-in
  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified) {
      setCloudSeeded(false);
      return;
    }

    let active = true;
    const initCloud = async () => {
      try {
        const seedInfo = await checkCloudSeeded();
        if (active) {
          setCloudSeeded(seedInfo.seeded);
          setCloudError(null);
        }
      } catch (err) {
        if (active) {
          setCloudError(err instanceof Error ? err.message : 'Cloud sync error');
        }
      }
    };
    void initCloud();

    const unsubListeners = subscribeVillageCollections({
      onWaterPoints: (waterPoints) => {
        setState((prev) => ({ ...prev, waterPoints }));
      },
      onComplaints: (complaints) => {
        setState((prev) => ({ ...prev, complaints }));
      },
      onSupportingReports: (supportingReports) => {
        setState((prev) => ({ ...prev, supportingReports }));
      },
      onQualityRecords: (qualityRecords) => {
        setState((prev) => ({ ...prev, qualityRecords }));
      },
      onNotifications: (notifications) => {
        setState((prev) => ({ ...prev, notifications }));
      },
      onMetaSeq: (nextComplaintSeq) => {
        setState((prev) => ({ ...prev, nextComplaintSeq }));
      },
    });

    return () => {
      active = false;
      unsubListeners();
    };
  }, [authReady, firebaseUser]);

  // Persist to localStorage backup
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors gracefully
    }
  }, [state]);

  // Load IndexedDB queue on mount
  const refreshOfflineQueue = useCallback(async () => {
    const items = await listOfflineSubmissions();
    setOfflineQueue(items);
  }, []);

  useEffect(() => {
    void refreshOfflineQueue();
  }, [refreshOfflineQueue]);

  // Listen to browser online/offline events
  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const now = useCallback(() => Date.now() + state.clockOffsetMs, [state.clockOffsetMs]);
  const currentTime = Date.now() + state.clockOffsetMs;

  const priorityMap = useMemo(() => {
    const map: Record<string, PriorityAssessment> = {};
    for (const wp of state.waterPoints) {
      map[wp.id] = assessWaterPointPriority(
        wp,
        state.complaints,
        state.qualityRecords,
        currentTime
      );
    }
    return map;
  }, [state.waterPoints, state.complaints, state.qualityRecords, currentTime]);

  const sortedAssessments = useMemo(
    () => Object.values(priorityMap).sort(sortAssessments),
    [priorityMap]
  );

  const visibleNotifications = useMemo(() => {
    return state.notifications
      .filter((n) => {
        if (n.targetUserId && n.targetUserId === currentUser.id) return true;
        if (n.targetRoles.includes(currentUser.role)) {
          if (currentUser.role === 'authority' && n.targetDeptId) {
            return n.targetDeptId === currentUser.departmentId;
          }
          if (n.targetUserId && currentUser.role === 'community') {
            return n.targetUserId === currentUser.id;
          }
          return true;
        }
        return false;
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [state.notifications, currentUser]);

  const unreadNotificationCount = useMemo(
    () =>
      visibleNotifications.filter((n) => !n.readByUserIds.includes(currentUser.id)).length,
    [visibleNotifications, currentUser.id]
  );

  const makeNotification = (
    partial: Omit<AppNotification, 'id' | 'readByUserIds'>
  ): AppNotification => ({
    ...partial,
    id: `NOTIF-${partial.createdAt}-${Math.random().toString(36).slice(2, 6)}`,
    readByUserIds: [],
  });

  const checkDeadlinesAndEmit = useCallback(
    (prev: JalMitraStoreState, simNow: number): AppNotification[] => {
      const generated: AppNotification[] = [];
      for (const c of prev.complaints) {
        if (!isComplaintActive(c) || !c.targetDate) continue;

        if (isComplaintOverdue(c, simNow)) {
          const alreadyEscalated = prev.notifications.some(
            (n) => n.type === 'overdue_escalation' && n.complaintId === c.id
          );
          if (!alreadyEscalated) {
            generated.push(
              makeNotification({
                targetRoles: ['admin', 'authority'],
                targetDeptId: c.assignedDepartmentId,
                type: 'overdue_escalation',
                titleEn: `Overdue Escalation: ${c.id} (${c.waterPointId})`,
                titleHi: `समय सीमा समाप्त: ${c.id} (${c.waterPointId})`,
                bodyEn: `Target repair date passed for ${c.waterPointId}. Escalated to Panchayat Supervisor.`,
                bodyHi: `${c.waterPointId} की मरम्मत समय सीमा निकल चुकी है। पर्यवेक्षक को सूचित किया गया।`,
                complaintId: c.id,
                waterPointId: c.waterPointId,
                createdAt: simNow,
              })
            );
          }
        } else if (c.targetDate - simNow <= DAY_MS) {
          const alreadyReminded = prev.notifications.some(
            (n) => n.type === 'deadline_reminder' && n.complaintId === c.id
          );
          if (!alreadyReminded) {
            generated.push(
              makeNotification({
                targetRoles: ['authority', 'admin'],
                targetDeptId: c.assignedDepartmentId,
                type: 'deadline_reminder',
                titleEn: `Deadline Reminder: ${c.id} due within 24h`,
                titleHi: `समय सीमा अनुस्मारक: ${c.id} (24 घंटे शेष)`,
                bodyEn: `Repair target date for ${c.waterPointId} is approaching.`,
                bodyHi: `${c.waterPointId} की मरम्मत की अंतिम तिथि नजदीक है।`,
                complaintId: c.id,
                waterPointId: c.waterPointId,
                createdAt: simNow,
              })
            );
          }
        }
      }
      return generated;
    },
    []
  );

  const loginWithCredentials = useCallback((loginId: string, password: string) => {
    const cleanId = loginId.trim().toLowerCase();
    const match = DEMO_USERS.find((u) => u.loginId.toLowerCase() === cleanId);
    if (!match) {
      return {
        ok: false as const,
        error: 'Portal ID not found. Check the portal username or view demo credentials.',
      };
    }
    if (match.password !== password) {
      return {
        ok: false as const,
        error: 'Incorrect password for this portal account.',
      };
    }
    try {
      localStorage.setItem(PORTAL_SESSION_KEY, match.id);
    } catch {
      // ignore
    }
    setPortalUserId(match.id);
    setState((prev) => ({ ...prev, currentUserId: match.id }));
    return { ok: true as const, user: match };
  }, []);

  const logoutPortal = useCallback(() => {
    try {
      localStorage.removeItem(PORTAL_SESSION_KEY);
      localStorage.removeItem(LEGACY_PORTAL_SESSION_KEY);
    } catch {
      // ignore
    }
    setPortalUserId(null);
  }, []);

  const switchUser = useCallback((userId: string) => {
    try {
      localStorage.setItem(PORTAL_SESSION_KEY, userId);
    } catch {
      // ignore
    }
    setPortalUserId(userId);
    setState((prev) => ({ ...prev, currentUserId: userId }));
  }, []);

  const connectCloudDatabase = useCallback(async () => {
    setCloudBusy(true);
    setCloudError(null);
    try {
      const cred = await signInWithGoogle();
      if (cred.user && cred.user.emailVerified) {
        const seedCheck = await checkCloudSeeded();
        if (!seedCheck.seeded) {
          const freshSeed = createSeedState(Date.now());
          await seedCloudDemoData(cred.user.uid, freshSeed, false);
          setCloudSeeded(true);
        } else {
          setCloudSeeded(true);
        }
      }
      setCloudError(null);
      setCloudBusy(false);
      return { ok: true as const };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setCloudError(msg);
      setCloudBusy(false);
      return { ok: false as const, error: msg };
    }
  }, []);

  const disconnectCloudDatabase = useCallback(async () => {
    await signOutFirebase();
    setCloudSeeded(false);
    setCloudError(null);
  }, []);

  const syncSeedToCloud = useCallback(
    async (overwrite = false) => {
      if (!firebaseUser || !firebaseUser.emailVerified) return;
      setCloudBusy(true);
      setCloudError(null);
      try {
        const fresh = createSeedState(Date.now());
        await seedCloudDemoData(firebaseUser.uid, fresh, overwrite);
        setCloudSeeded(true);
        setCloudError(null);
        setState((prev) => ({
          ...fresh,
          currentUserId: prev.currentUserId,
          language: prev.language,
        }));
      } catch (err) {
        setCloudError(err instanceof Error ? err.message : 'Failed to sync seed data.');
      } finally {
        setCloudBusy(false);
      }
    },
    [firebaseUser]
  );

  const setLanguage = useCallback((lang: Language) => {
    setState((prev) => ({ ...prev, language: lang }));
  }, []);

  const setSimulateOffline = useCallback((sim: boolean) => {
    setState((prev) => ({ ...prev, simulateOffline: sim }));
  }, []);

  const advanceClockDays = useCallback(
    (days: number) => {
      setState((prev) => {
        const nextOffset = prev.clockOffsetMs + days * DAY_MS;
        const simNow = Date.now() + nextOffset;
        const newNotifs = checkDeadlinesAndEmit(prev, simNow);
        return {
          ...prev,
          clockOffsetMs: nextOffset,
          notifications: [...newNotifs, ...prev.notifications],
        };
      });
    },
    [checkDeadlinesAndEmit]
  );

  const resetClock = useCallback(() => {
    setState((prev) => ({ ...prev, clockOffsetMs: 0 }));
  }, []);

  const resetDemoData = useCallback(async () => {
    localStorage.removeItem(STORAGE_KEY);
    await clearOfflineDb();
    await refreshOfflineQueue();
    setSyncBanner(null);
    const fresh = createSeedState(Date.now());
    setState((prev) => ({
      ...fresh,
      currentUserId: prev.currentUserId,
      language: prev.language,
    }));
    if (cloudConnected && firebaseUser) {
      setCloudBusy(true);
      try {
        await seedCloudDemoData(firebaseUser.uid, fresh, true);
        setCloudSeeded(true);
      } finally {
        setCloudBusy(false);
      }
    }
  }, [cloudConnected, firebaseUser, refreshOfflineQueue]);

  const registerWaterPoint = useCallback(
    (input: NewWaterPointInput): WaterPoint => {
      const ts = now();
      const maxNum = state.waterPoints.reduce((max, wp) => {
        const m = wp.id.match(/HP-(\d+)/);
        return m ? Math.max(max, Number(m[1])) : max;
      }, 12);
      const id = `HP-${String(maxNum + 1).padStart(3, '0')}`;
      const newWp: WaterPoint = {
        id,
        name: input.name.trim(),
        nameHi: input.nameHi.trim() || input.name.trim(),
        type: input.type,
        ward: input.ward.trim() || 'Ward 1',
        landmark: input.landmark.trim() || 'Rampur',
        lat: input.lat,
        lng: input.lng,
        status: 'working',
        alternativeSource: input.alternativeSource,
        peopleServed: input.peopleServed,
        installedYear: new Date(ts).getFullYear(),
        registeredBy: currentUser.name,
        createdAt: ts,
      };
      setState((prev) => ({
        ...prev,
        waterPoints: [...prev.waterPoints, newWp],
      }));
      if (cloudConnected && firebaseUser && isOnline) {
        void cloudCreateWaterPoint(newWp, firebaseUser.uid).catch((err) =>
          setCloudError(err instanceof Error ? err.message : 'Cloud write error')
        );
      }
      return newWp;
    },
    [cloudConnected, currentUser.name, firebaseUser, isOnline, now, state.waterPoints]
  );

  const updateWaterPointDetails = useCallback(
    (
      wpId: string,
      patch: Partial<Pick<WaterPoint, 'status' | 'alternativeSource' | 'peopleServed'>>
    ) => {
      setState((prev) => ({
        ...prev,
        waterPoints: prev.waterPoints.map((wp) =>
          wp.id === wpId ? { ...wp, ...patch } : wp
        ),
      }));
      if (cloudConnected && isOnline) {
        void cloudUpdateWaterPoint(wpId, patch).catch((err) =>
          setCloudError(err instanceof Error ? err.message : 'Cloud update error')
        );
      }
    },
    [cloudConnected, isOnline]
  );

  const commitComplaintOnline = useCallback(
    (
      prev: JalMitraStoreState,
      input: NewComplaintInput,
      actor: { id: string; name: string; role: Role },
      ts: number,
      fromOfflineSync = false
    ): {
      nextState: JalMitraStoreState;
      created: Complaint | null;
      duplicateFoundId?: string;
      updatedWpStatus?: WaterPointStatus;
      newQualityRecord?: WaterQualityRecord;
      newNotifications: AppNotification[];
      nextSeq: number;
    } => {
      const alreadyExists = prev.complaints.find(
        (c) => c.submissionId === input.submissionId
      );
      if (alreadyExists) {
        return {
          nextState: prev,
          created: null,
          newNotifications: [],
          nextSeq: prev.nextComplaintSeq,
        };
      }

      const wp = prev.waterPoints.find((w) => w.id === input.waterPointId);
      const aiMismatch =
        input.aiResults?.photoCheck?.looksLikeWaterPoint === 'no' ||
        input.aiResults?.photoCheck?.matchesDescription === 'no';

      const { flags, distanceMeters } = evaluateSuspiciousFlags({
        photoHash: input.photoHash,
        existingComplaints: prev.complaints,
        gps: input.gps,
        waterPoint: wp,
        aiPhotoMismatch: aiMismatch,
      });

      const isSuspicious = flags.length > 0;
      const seqStr = String(prev.nextComplaintSeq).padStart(4, '0');
      const id = `JAL-2026-${seqStr}`;

      let syncedDupMatchId: string | undefined;
      if (fromOfflineSync) {
        const dupCandidates = findDuplicateCandidates(
          input.waterPointId,
          input.category,
          input.description,
          prev.complaints,
          ts
        );
        if (dupCandidates.length > 0) {
          syncedDupMatchId = dupCandidates[0].complaint.id;
        }
      }

      const initialStatus: WorkflowStatus = isSuspicious ? 'Under Verification' : 'Submitted';

      const newComplaint: Complaint = {
        id,
        submissionId: input.submissionId,
        waterPointId: input.waterPointId,
        category: input.category,
        description: input.description.trim(),
        createdByUserId: actor.id,
        createdByName: actor.name,
        createdByRole: actor.role,
        filedOnBehalfOfVillager: actor.role === 'volunteer',
        villagerName: actor.role === 'volunteer' ? input.villagerName?.trim() : undefined,
        createdAt: ts,
        updatedAt: ts,
        status: initialStatus,
        evidenceStatus: isSuspicious ? 'Under Verification' : 'Submitted',
        photoDataUrl: input.photoDataUrl,
        photoHash: input.photoHash,
        gps: input.gps ? { ...input.gps, distanceMeters } : undefined,
        suspiciousFlags: flags,
        independentReportCount: 1,
        repairHistory: [],
        auditLog: [
          {
            id: `AUD-${ts}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: ts,
            actorId: actor.id,
            actorName: actor.name,
            actorRole: actor.role,
            action: fromOfflineSync
              ? 'Synced from offline queue'
              : actor.role === 'volunteer'
                ? `Submitted on behalf of ${input.villagerName || 'villager'}`
                : 'Submitted complaint',
            toStatus: initialStatus,
            note: isSuspicious
              ? `Routed to admin review: ${flags.join('; ')}`
              : syncedDupMatchId
                ? `Post-sync duplicate detection flagged similarity with ${syncedDupMatchId}`
                : undefined,
          },
        ],
        aiResults: input.aiResults,
      };

      let nextWpStatus: WaterPointStatus | undefined;
      if (['No Water', 'Pump Damaged', 'Mechanical Failure'].includes(input.category)) {
        nextWpStatus = 'not_working';
      } else if (input.category === 'Water Quality Concern') {
        if (wp && wp.status === 'working') nextWpStatus = 'quality_concern';
      } else if (['Leakage', 'Broken Tap', 'Low Supply'].includes(input.category)) {
        if (wp && wp.status === 'working') nextWpStatus = 'under_maintenance';
      }

      const nextWaterPoints = nextWpStatus
        ? prev.waterPoints.map((w) =>
            w.id === input.waterPointId ? { ...w, status: nextWpStatus! } : w
          )
        : prev.waterPoints;

      const newQualityRecord: WaterQualityRecord | undefined =
        input.category === 'Water Quality Concern'
          ? {
              id: `WQ-${ts}`,
              waterPointId: input.waterPointId,
              date: ts,
              testerName: actor.name,
              testerRole: actor.role === 'volunteer' ? 'Village Volunteer' : 'Community Member',
              method: 'Community Observation',
              status: 'Community Quality Concern' as WaterQualityStatus,
              notes: input.description.trim().slice(0, 180),
            }
          : undefined;

      const nextQualityRecords = newQualityRecord
        ? [newQualityRecord, ...prev.qualityRecords]
        : prev.qualityRecords;

      const newNotifs: AppNotification[] = [
        makeNotification({
          targetRoles: ['admin'],
          type: isSuspicious ? 'suspicious_report' : 'new_complaint',
          titleEn: isSuspicious
            ? `Suspicious Evidence Review: ${id} (${input.waterPointId})`
            : `New Complaint: ${id} (${input.waterPointId})`,
          titleHi: isSuspicious
            ? `संदिग्ध साक्ष्य समीक्षा: ${id} (${input.waterPointId})`
            : `नई शिकायत: ${id} (${input.waterPointId})`,
          bodyEn: isSuspicious
            ? flags[0]
            : `${actor.name} reported "${input.category}" at ${wp?.name || input.waterPointId}.`,
          bodyHi: isSuspicious
            ? flags[0]
            : `${actor.name} ने ${wp?.nameHi || input.waterPointId} पर "${input.category}" की रिपोर्ट की।`,
          complaintId: id,
          waterPointId: input.waterPointId,
          createdAt: ts,
        }),
      ];

      if (input.category === 'Water Quality Concern') {
        newNotifs.push(
          makeNotification({
            targetRoles: ['authority', 'admin'],
            targetDeptId: 'dept-phed',
            type: 'quality_test_needed',
            titleEn: `Quality Test Needed: ${input.waterPointId}`,
            titleHi: `जल गुणवत्ता परीक्षण आवश्यक: ${input.waterPointId}`,
            bodyEn: `Community quality concern logged on ${input.waterPointId}. Authorized PHED test required.`,
            bodyHi: `${input.waterPointId} पर गुणवत्ता चिंता दर्ज हुई है। PHED परीक्षण आवश्यक है।`,
            complaintId: id,
            waterPointId: input.waterPointId,
            createdAt: ts,
          })
        );
      }

      if (syncedDupMatchId) {
        newNotifs.push(
          makeNotification({
            targetRoles: ['admin'],
            type: 'duplicate',
            titleEn: `Post-Sync Duplicate Candidate: ${id} ≈ ${syncedDupMatchId}`,
            titleHi: `सिंक के बाद संभावित डुप्लिकेट: ${id} ≈ ${syncedDupMatchId}`,
            bodyEn: `Offline complaint ${id} matched existing open complaint ${syncedDupMatchId}.`,
            bodyHi: `ऑफ़लाइन शिकायत ${id} मौजूदा शिकायत ${syncedDupMatchId} से मेल खाती है।`,
            complaintId: id,
            waterPointId: input.waterPointId,
            createdAt: ts,
          })
        );
      }

      const nextSeq = prev.nextComplaintSeq + 1;

      return {
        nextState: {
          ...prev,
          waterPoints: nextWaterPoints,
          complaints: [newComplaint, ...prev.complaints],
          qualityRecords: nextQualityRecords,
          notifications: [...newNotifs, ...prev.notifications],
          nextComplaintSeq: nextSeq,
        },
        created: newComplaint,
        duplicateFoundId: syncedDupMatchId,
        updatedWpStatus: nextWpStatus,
        newQualityRecord,
        newNotifications: newNotifs,
        nextSeq,
      };
    },
    []
  );

  const submitComplaint = useCallback(
    async (input: NewComplaintInput) => {
      const ts = now();
      if (!isOnline) {
        const record: OfflineSubmissionRecord = {
          submissionId: input.submissionId,
          syncState: 'Waiting to Sync',
          savedAt: ts,
          payload: {
            submissionId: input.submissionId,
            waterPointId: input.waterPointId,
            category: input.category,
            description: input.description.trim(),
            createdByUserId: currentUser.id,
            createdByName: currentUser.name,
            createdByRole: currentUser.role,
            filedOnBehalfOfVillager: currentUser.role === 'volunteer',
            villagerName: input.villagerName,
            createdAt: ts,
            updatedAt: ts,
            status: 'Submitted',
            evidenceStatus: 'Submitted',
            photoDataUrl: input.photoDataUrl,
            photoHash: input.photoHash,
            gps: input.gps,
            suspiciousFlags: [],
            aiResults: input.aiResults,
          },
        };
        await saveOfflineSubmission(record);
        await refreshOfflineQueue();
        return { ok: true as const, mode: 'offline' as const, record };
      }

      const res = commitComplaintOnline(
        state,
        input,
        { id: currentUser.id, name: currentUser.name, role: currentUser.role },
        ts,
        false
      );

      setState(res.nextState);

      if (cloudConnected && firebaseUser && res.created) {
        const cloudSyncPromise = cloudCommitNewComplaint({
          uid: firebaseUser.uid,
          complaint: res.created,
          nextSeq: res.nextSeq,
          updatedWp: res.updatedWpStatus
            ? { id: res.created.waterPointId, status: res.updatedWpStatus }
            : undefined,
          newQualityRecord: res.newQualityRecord,
          newNotifications: res.newNotifications,
        }).catch((err) => {
          setCloudError(err instanceof Error ? err.message : 'Cloud sync delayed');
        });

        await Promise.race([
          cloudSyncPromise,
          new Promise<void>((resolve) => setTimeout(resolve, 2500)),
        ]);
      }

      return {
        ok: true as const,
        mode: 'online' as const,
        complaint: res.created!,
      };
    },
    [
      cloudConnected,
      commitComplaintOnline,
      currentUser,
      firebaseUser,
      isOnline,
      now,
      refreshOfflineQueue,
      state,
    ]
  );

  const syncOfflineQueue = useCallback(async () => {
    if (!isOnline) return;
    const queued = await listOfflineSubmissions();
    const pending = queued.filter(
      (r) =>
        r.syncState === 'Waiting to Sync' ||
        r.syncState === 'Saved Offline' ||
        r.syncState === 'Sync Failed - Retry'
    );
    if (pending.length === 0) return;

    let syncedCount = 0;
    let dupCount = 0;
    let workingState = state;

    for (const item of pending) {
      try {
        const p = item.payload;
        const ts = now();
        const res = commitComplaintOnline(
          workingState,
          {
            submissionId: p.submissionId,
            waterPointId: p.waterPointId,
            category: p.category,
            description: p.description,
            villagerName: p.villagerName,
            photoDataUrl: p.photoDataUrl,
            photoHash: p.photoHash,
            gps: p.gps,
            aiResults: p.aiResults,
          },
          {
            id: p.createdByUserId,
            name: p.createdByName,
            role: p.createdByRole,
          },
          ts,
          true
        );

        workingState = res.nextState;
        setState(workingState);

        if (cloudConnected && firebaseUser && res.created) {
          await cloudCommitNewComplaint({
            uid: firebaseUser.uid,
            complaint: res.created,
            nextSeq: res.nextSeq,
            updatedWp: res.updatedWpStatus
              ? { id: res.created.waterPointId, status: res.updatedWpStatus }
              : undefined,
            newQualityRecord: res.newQualityRecord,
            newNotifications: res.newNotifications,
          });
        }

        if (res.duplicateFoundId) dupCount += 1;
        await updateOfflineSubmissionState(item.submissionId, 'Successfully Synced');
        syncedCount += 1;
      } catch (err) {
        await updateOfflineSubmissionState(
          item.submissionId,
          'Sync Failed - Retry',
          err instanceof Error ? err.message : 'Sync failed'
        );
      }
    }

    await refreshOfflineQueue();
    if (syncedCount > 0) {
      setSyncBanner(
        `Successfully Synced ${syncedCount} offline report(s)` +
          (dupCount > 0 ? ` (${dupCount} matched existing open complaint on duplicate check).` : '.')
      );
    }
  }, [
    cloudConnected,
    commitComplaintOnline,
    firebaseUser,
    isOnline,
    now,
    refreshOfflineQueue,
    state,
  ]);

  useEffect(() => {
    if (
      isOnline &&
      offlineQueue.some(
        (q) => q.syncState === 'Waiting to Sync' || q.syncState === 'Saved Offline'
      )
    ) {
      void syncOfflineQueue();
    }
  }, [isOnline, offlineQueue, syncOfflineQueue]);

  const supportExistingComplaint = useCallback(
    (complaintId: string, note: string) => {
      const target = state.complaints.find((c) => c.id === complaintId);
      if (!target) {
        return { ok: false as const, error: 'Target complaint not found.' };
      }

      const alreadySupported =
        target.createdByUserId === currentUser.id ||
        state.supportingReports.some(
          (sr) => sr.complaintId === complaintId && sr.userId === currentUser.id
        );

      if (alreadySupported) {
        return {
          ok: false as const,
          error: 'You have already reported or supported this complaint.',
        };
      }

      const ts = now();
      const supId = `SUP-${ts}-${Math.random().toString(36).slice(2, 5)}`;

      const updatedTarget: Complaint = {
        ...target,
        independentReportCount: target.independentReportCount + 1,
        updatedAt: ts,
        auditLog: [
          ...target.auditLog,
          {
            id: `AUD-${ts}-sup`,
            timestamp: ts,
            actorId: currentUser.id,
            actorName: currentUser.name,
            actorRole: currentUser.role,
            action: `Supported existing complaint (${target.independentReportCount + 1} total reports)`,
            note: note.trim() || undefined,
          },
        ],
      };

      const newSr = {
        id: supId,
        complaintId,
        waterPointId: target.waterPointId,
        userId: currentUser.id,
        userName: currentUser.name,
        note: note.trim() || 'Confirmed same issue at water point.',
        createdAt: ts,
      };

      const notif = makeNotification({
        targetRoles: ['admin'],
        type: 'duplicate',
        titleEn: `Complaint Supported: ${complaintId} (${target.waterPointId})`,
        titleHi: `शिकायत का समर्थन: ${complaintId} (${target.waterPointId})`,
        bodyEn: `${currentUser.name} supported existing complaint ${complaintId}. Report count increased to ${target.independentReportCount + 1}; no duplicate repair task created.`,
        bodyHi: `${currentUser.name} ने मौजूदा शिकायत ${complaintId} का समर्थन किया। कुल रिपोर्ट ${target.independentReportCount + 1} हुई।`,
        complaintId,
        waterPointId: target.waterPointId,
        createdAt: ts,
      });

      setState((prev) => ({
        ...prev,
        complaints: prev.complaints.map((c) =>
          c.id === complaintId ? updatedTarget : c
        ),
        supportingReports: [newSr, ...prev.supportingReports],
        notifications: [notif, ...prev.notifications],
      }));

      if (cloudConnected && firebaseUser && isOnline) {
        void cloudSupportExistingComplaint({
          uid: firebaseUser.uid,
          supportingReport: newSr,
          updatedComplaint: updatedTarget,
          notification: notif,
        }).catch((err) =>
          setCloudError(err instanceof Error ? err.message : 'Cloud support write error')
        );
      }

      return { ok: true as const };
    },
    [
      cloudConnected,
      currentUser,
      firebaseUser,
      isOnline,
      now,
      state.complaints,
      state.supportingReports,
    ]
  );

  const performTransitionChain = useCallback(
    (
      complaintId: string,
      steps: Array<{
        toStatus: WorkflowStatus;
        actionLabel: string;
        note?: string;
        rejectionReason?: string;
        duplicateOfId?: string;
        assignedDepartmentId?: string;
        assignedWorkerName?: string;
        targetDate?: number;
        adminInstructions?: string;
        partsReplaced?: string[];
        completionReport?: string;
        completionPhotoDataUrl?: string;
      }>
    ) => {
      const target = state.complaints.find((c) => c.id === complaintId);
      if (!target) {
        return { ok: false as const, error: 'Complaint not found.' };
      }
      if (steps.length === 0) {
        return { ok: false as const, error: 'No transition steps provided.' };
      }

      const ts = now();
      let working = target;
      for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        const result = transitionComplaintStatus({
          complaint: working,
          toStatus: step.toStatus,
          actorId: currentUser.id,
          actorName: currentUser.name,
          actorRole: currentUser.role,
          currentTime: ts + i,
          actionLabel: step.actionLabel,
          note: step.note,
          rejectionReason: step.rejectionReason,
          duplicateOfId: step.duplicateOfId,
          assignedDepartmentId: step.assignedDepartmentId,
          assignedWorkerName: step.assignedWorkerName,
          targetDate: step.targetDate,
          adminInstructions: step.adminInstructions,
          partsReplaced: step.partsReplaced,
          completionReport: step.completionReport,
          completionPhotoDataUrl: step.completionPhotoDataUrl,
        });
        if (!result.ok) {
          return result;
        }
        working = result.complaint;
      }

      const updated = working;
      const finalStep = steps[steps.length - 1];
      const newNotifs: AppNotification[] = [];
      const deptName =
        DEPARTMENTS.find((d) => d.id === updated.assignedDepartmentId)?.shortName ||
        'Authority';

      if (finalStep.toStatus === 'Assigned') {
        newNotifs.push(
          makeNotification({
            targetRoles: ['authority'],
            targetDeptId: updated.assignedDepartmentId,
            type: 'assignment',
            titleEn: `Work Assigned to ${deptName}: ${updated.id}`,
            titleHi: `${deptName} को कार्य सौंपा गया: ${updated.id}`,
            bodyEn: `Water point ${updated.waterPointId} assigned with target date ${updated.targetDate ? new Date(updated.targetDate).toLocaleDateString() : 'TBD'}.`,
            bodyHi: `जल स्रोत ${updated.waterPointId} की मरम्मत सौंपी गई।`,
            complaintId: updated.id,
            waterPointId: updated.waterPointId,
            createdAt: ts,
          })
        );
      } else if (finalStep.toStatus === 'Accepted') {
        newNotifs.push(
          makeNotification({
            targetRoles: ['admin', 'community'],
            targetUserId: updated.createdByUserId,
            type: 'acceptance',
            titleEn: `Repair Accepted: ${updated.id}`,
            titleHi: `मरम्मत कार्य स्वीकृत: ${updated.id}`,
            bodyEn: `${deptName} accepted ${updated.id} and assigned worker ${updated.assignedWorkerName || 'team'}.`,
            bodyHi: `${deptName} ने शिकायत ${updated.id} स्वीकार की।`,
            complaintId: updated.id,
            waterPointId: updated.waterPointId,
            createdAt: ts,
          })
        );
      } else if (finalStep.toStatus === 'In Progress') {
        newNotifs.push(
          makeNotification({
            targetRoles: ['admin', 'community', 'volunteer'],
            targetUserId: updated.createdByUserId,
            type: 'repair_start',
            titleEn: `Repair Started: ${updated.id} (${updated.waterPointId})`,
            titleHi: `मरम्मत शुरू हुई: ${updated.id} (${updated.waterPointId})`,
            bodyEn: `${updated.assignedWorkerName || 'Field worker'} started repair on ${updated.waterPointId}.`,
            bodyHi: `${updated.assignedWorkerName || 'तकनीशियन'} ने ${updated.waterPointId} पर मरम्मत शुरू की।`,
            complaintId: updated.id,
            waterPointId: updated.waterPointId,
            createdAt: ts,
          })
        );
      } else if (finalStep.toStatus === 'Awaiting Community Verification') {
        newNotifs.push(
          makeNotification({
            targetRoles: ['community', 'volunteer', 'admin'],
            targetUserId: updated.createdByUserId,
            type: 'completion',
            titleEn: `Verify Repair: ${updated.id} (${updated.waterPointId})`,
            titleHi: `मरम्मत सत्यापित करें: ${updated.id} (${updated.waterPointId})`,
            bodyEn: `${deptName} submitted completion report. Please confirm if working.`,
            bodyHi: `${deptName} ने मरम्मत रिपोर्ट जमा की है। कृपया काम करने की पुष्टि करें।`,
            complaintId: updated.id,
            waterPointId: updated.waterPointId,
            createdAt: ts,
          })
        );
      } else if (finalStep.toStatus === 'Resolved') {
        newNotifs.push(
          makeNotification({
            targetRoles: ['admin', 'authority'],
            targetDeptId: updated.assignedDepartmentId,
            type: 'verification',
            titleEn: `Verified Working & Resolved: ${updated.id}`,
            titleHi: `सत्यापित एवं हल: ${updated.id}`,
            bodyEn: `${currentUser.name} verified ${updated.waterPointId} is working cleanly.`,
            bodyHi: `${currentUser.name} ने पुष्टि की कि ${updated.waterPointId} ठीक से काम कर रहा है।`,
            complaintId: updated.id,
            waterPointId: updated.waterPointId,
            createdAt: ts,
          })
        );
      } else if (finalStep.toStatus === 'Reopened') {
        newNotifs.push(
          makeNotification({
            targetRoles: ['admin', 'authority'],
            targetDeptId: updated.assignedDepartmentId,
            type: 'reopening',
            titleEn: `Complaint Reopened: ${updated.id} (${updated.waterPointId})`,
            titleHi: `शिकायत पुनः खोली गई: ${updated.id} (${updated.waterPointId})`,
            bodyEn: `${currentUser.name} marked ${updated.waterPointId} Still Not Working. Previous repair record preserved.`,
            bodyHi: `${currentUser.name} ने ${updated.waterPointId} को अभी भी खराब बताया।`,
            complaintId: updated.id,
            waterPointId: updated.waterPointId,
            createdAt: ts,
          })
        );
      } else if (finalStep.toStatus === 'Duplicate' && finalStep.duplicateOfId) {
        newNotifs.push(
          makeNotification({
            targetRoles: ['admin', 'community'],
            targetUserId: updated.createdByUserId,
            type: 'duplicate',
            titleEn: `Complaint Linked as Duplicate: ${updated.id} → ${finalStep.duplicateOfId}`,
            titleHi: `शिकायत डुप्लिकेट के रूप में जुड़ी: ${updated.id} → ${finalStep.duplicateOfId}`,
            bodyEn: `${updated.id} was linked to ${finalStep.duplicateOfId}; report count on ${finalStep.duplicateOfId} increased.`,
            bodyHi: `${updated.id} को ${finalStep.duplicateOfId} से जोड़ा गया।`,
            complaintId: finalStep.duplicateOfId,
            waterPointId: updated.waterPointId,
            createdAt: ts,
          })
        );
      } else if (finalStep.toStatus === 'Rejected') {
        newNotifs.push(
          makeNotification({
            targetRoles: ['community', 'volunteer', 'admin'],
            targetUserId: updated.createdByUserId,
            type: 'verification',
            titleEn: `Complaint Rejected: ${updated.id}`,
            titleHi: `शिकायत अस्वीकृत: ${updated.id}`,
            bodyEn: `Reason: ${updated.rejectionReason}`,
            bodyHi: `कारण: ${updated.rejectionReason}`,
            complaintId: updated.id,
            waterPointId: updated.waterPointId,
            createdAt: ts,
          })
        );
      }

      let originalUpdated: Complaint | undefined;
      if (finalStep.toStatus === 'Duplicate' && finalStep.duplicateOfId) {
        const orig = state.complaints.find((c) => c.id === finalStep.duplicateOfId);
        if (orig) {
          originalUpdated = {
            ...orig,
            independentReportCount: orig.independentReportCount + 1,
            updatedAt: ts,
            auditLog: [
              ...orig.auditLog,
              {
                id: `AUD-${ts}-dup`,
                timestamp: ts,
                actorId: currentUser.id,
                actorName: currentUser.name,
                actorRole: currentUser.role,
                action: `Linked duplicate complaint ${updated.id} (+1 report)`,
              },
            ],
          };
        }
      }

      let nextWpStatus: WaterPointStatus | undefined;
      if (finalStep.toStatus === 'In Progress') {
        nextWpStatus = 'under_maintenance';
      } else if (finalStep.toStatus === 'Resolved') {
        nextWpStatus = 'working';
      } else if (finalStep.toStatus === 'Reopened') {
        nextWpStatus = 'not_working';
      }

      setState((prev) => {
        let nextComplaints = prev.complaints.map((c) =>
          c.id === updated.id ? updated : c
        );
        if (originalUpdated) {
          nextComplaints = nextComplaints.map((c) =>
            c.id === originalUpdated!.id ? originalUpdated! : c
          );
        }
        const nextWaterPoints = nextWpStatus
          ? prev.waterPoints.map((w) =>
              w.id === updated.waterPointId ? { ...w, status: nextWpStatus! } : w
            )
          : prev.waterPoints;

        return {
          ...prev,
          complaints: nextComplaints,
          waterPoints: nextWaterPoints,
          notifications: [...newNotifs, ...prev.notifications],
        };
      });

      if (cloudConnected && firebaseUser && isOnline) {
        void cloudApplyTransition({
          uid: firebaseUser.uid,
          updatedComplaint: updated,
          originalComplaintUpdated: originalUpdated,
          updatedWp: nextWpStatus
            ? { id: updated.waterPointId, status: nextWpStatus }
            : undefined,
          newNotifications: newNotifs,
        }).catch((err) =>
          setCloudError(err instanceof Error ? err.message : 'Cloud transition error')
        );
      }

      return { ok: true as const };
    },
    [cloudConnected, currentUser, firebaseUser, isOnline, now, state.complaints]
  );

  const performTransition = useCallback(
    (params: {
      complaintId: string;
      toStatus: WorkflowStatus;
      actionLabel: string;
      note?: string;
      rejectionReason?: string;
      duplicateOfId?: string;
      assignedDepartmentId?: string;
      assignedWorkerName?: string;
      targetDate?: number;
      adminInstructions?: string;
      partsReplaced?: string[];
      completionReport?: string;
      completionPhotoDataUrl?: string;
    }) => {
      return performTransitionChain(params.complaintId, [params]);
    },
    [performTransitionChain]
  );

  const requestMoreInformation = useCallback(
    (complaintId: string, note: string) => {
      if (!note.trim()) {
        return { ok: false as const, error: 'Please specify what information is needed.' };
      }
      const target = state.complaints.find((c) => c.id === complaintId);
      if (!target) return { ok: false as const, error: 'Complaint not found.' };
      const ts = now();

      const nextStatus: WorkflowStatus =
        target.status === 'Submitted' ? 'Under Verification' : target.status;

      const updated: Complaint = {
        ...target,
        status: nextStatus,
        evidenceStatus: 'Needs More Information',
        updatedAt: ts,
        auditLog: [
          ...target.auditLog,
          {
            id: `AUD-${ts}-info`,
            timestamp: ts,
            actorId: currentUser.id,
            actorName: currentUser.name,
            actorRole: currentUser.role,
            action: 'Requested more information (Needs More Information)',
            fromStatus: target.status,
            toStatus: nextStatus,
            note: note.trim(),
          },
        ],
      };

      const notif = makeNotification({
        targetRoles: ['community', 'volunteer'],
        targetUserId: target.createdByUserId,
        type: 'suspicious_report',
        titleEn: `More Information Needed: ${complaintId}`,
        titleHi: `अतिरिक्त जानकारी आवश्यक: ${complaintId}`,
        bodyEn: note.trim(),
        bodyHi: note.trim(),
        complaintId,
        waterPointId: target.waterPointId,
        createdAt: ts,
      });

      setState((prev) => ({
        ...prev,
        complaints: prev.complaints.map((c) => (c.id === complaintId ? updated : c)),
        notifications: [notif, ...prev.notifications],
      }));

      if (cloudConnected && firebaseUser && isOnline) {
        void cloudApplyTransition({
          uid: firebaseUser.uid,
          updatedComplaint: updated,
          newNotifications: [notif],
        }).catch((err) =>
          setCloudError(err instanceof Error ? err.message : 'Cloud update error')
        );
      }

      return { ok: true as const };
    },
    [cloudConnected, currentUser, firebaseUser, isOnline, now, state.complaints]
  );

  const overridePriority = useCallback(
    (complaintId: string, level: PriorityLevel, reason: string) => {
      if (!reason.trim()) {
        return { ok: false as const, error: 'Reason is required to override priority.' };
      }
      const target = state.complaints.find((c) => c.id === complaintId);
      if (!target) return { ok: false as const, error: 'Complaint not found.' };
      const computed = priorityMap[target.waterPointId]?.computedLevel || 'MEDIUM';
      const ts = now();

      const overrideObj = {
        level,
        reason: reason.trim(),
        overriddenBy: currentUser.name,
        overriddenAt: ts,
        originalComputed: computed,
      };
      const newAudit = [
        ...target.auditLog,
        {
          id: `AUD-${ts}-prio`,
          timestamp: ts,
          actorId: currentUser.id,
          actorName: currentUser.name,
          actorRole: currentUser.role,
          action: `Priority overridden: ${computed} -> ${level}`,
          note: reason.trim(),
        },
      ];

      setState((prev) => ({
        ...prev,
        complaints: prev.complaints.map((c) =>
          c.id === complaintId
            ? {
                ...c,
                updatedAt: ts,
                priorityOverride: overrideObj,
                auditLog: newAudit,
              }
            : c
        ),
      }));

      if (cloudConnected && isOnline) {
        void cloudUpdatePriorityOverride({
          complaintId,
          priorityOverride: overrideObj,
          auditLog: newAudit,
          displayUpdatedAt: ts,
        }).catch((err) =>
          setCloudError(err instanceof Error ? err.message : 'Priority update error')
        );
      }

      return { ok: true as const };
    },
    [cloudConnected, currentUser, isOnline, now, priorityMap, state.complaints]
  );

  const clearPriorityOverride = useCallback(
    (complaintId: string) => {
      const target = state.complaints.find((c) => c.id === complaintId);
      if (!target || !target.priorityOverride) return;
      const ts = now();
      const newAudit = [
        ...target.auditLog,
        {
          id: `AUD-${ts}-prioclr`,
          timestamp: ts,
          actorId: currentUser.id,
          actorName: currentUser.name,
          actorRole: currentUser.role,
          action: 'Cleared priority override (restored rule-based priority)',
        },
      ];

      setState((prev) => ({
        ...prev,
        complaints: prev.complaints.map((c) =>
          c.id === complaintId
            ? {
                ...c,
                updatedAt: ts,
                priorityOverride: undefined,
                auditLog: newAudit,
              }
            : c
        ),
      }));

      if (cloudConnected && isOnline) {
        void cloudUpdatePriorityOverride({
          complaintId,
          priorityOverride: null,
          auditLog: newAudit,
          displayUpdatedAt: ts,
        }).catch((err) =>
          setCloudError(err instanceof Error ? err.message : 'Priority restore error')
        );
      }
    },
    [cloudConnected, currentUser, isOnline, now, state.complaints]
  );

  const saveComplaintTranslation = useCallback(
    (complaintId: string, translation: AiTranslationResult) => {
      const target = state.complaints.find((c) => c.id === complaintId);
      const nextAiResults = { ...(target?.aiResults || {}), translation };
      setState((prev) => ({
        ...prev,
        complaints: prev.complaints.map((c) =>
          c.id === complaintId ? { ...c, aiResults: nextAiResults } : c
        ),
      }));
      if (cloudConnected && isOnline) {
        void cloudSaveTranslation(complaintId, nextAiResults).catch((err) =>
          setCloudError(err instanceof Error ? err.message : 'Translation save error')
        );
      }
    },
    [cloudConnected, isOnline, state.complaints]
  );

  const addQualityRecord = useCallback(
    (input: NewQualityInput) => {
      const canVerify =
        currentUser.role === 'admin' || Boolean(currentUser.canVerifyWaterQuality);
      if (
        (input.status === 'Verified Test Result' ||
          input.status === 'Requires Further Testing') &&
        !canVerify
      ) {
        return {
          ok: false as const,
          error:
            'Only the authorized PHED tester or Panchayat Admin can record verified water-quality results.',
        };
      }

      const ts = now();
      const seriousFail =
        canVerify &&
        (input.bacterialResult === 'Fail' ||
          (input.fluoride !== undefined && input.fluoride > 1.5) ||
          (input.pH !== undefined && (input.pH < 6.0 || input.pH > 9.0)) ||
          (input.turbidity !== undefined && input.turbidity > 10));

      const finalStatus: WaterQualityStatus = !canVerify
        ? 'Community Quality Concern'
        : seriousFail && input.status === 'Verified Test Result'
          ? 'Requires Further Testing'
          : input.status;

      const record: WaterQualityRecord = {
        id: `WQ-${ts}-${Math.random().toString(36).slice(2, 5)}`,
        waterPointId: input.waterPointId,
        pH: canVerify ? input.pH : undefined,
        tds: canVerify ? input.tds : undefined,
        turbidity: canVerify ? input.turbidity : undefined,
        fluoride: canVerify ? input.fluoride : undefined,
        bacterialResult: canVerify ? input.bacterialResult : undefined,
        seriousFail,
        date: ts,
        testerName: currentUser.name,
        testerRole: canVerify ? 'Authorized Tester' : currentUser.subtitle,
        method: canVerify ? input.method : 'Community Observation',
        status: finalStatus,
        notes: input.notes?.trim(),
      };

      const targetWp = state.waterPoints.find((w) => w.id === input.waterPointId);
      let nextWpStatus: WaterPointStatus | undefined;
      if (targetWp) {
        if (seriousFail || finalStatus === 'Community Quality Concern') {
          nextWpStatus =
            targetWp.status === 'not_working' ? 'not_working' : 'quality_concern';
        } else if (
          finalStatus === 'Verified Test Result' &&
          !seriousFail &&
          targetWp.status === 'quality_concern'
        ) {
          nextWpStatus = 'working';
        }
      }

      const notif =
        finalStatus === 'Community Quality Concern' || seriousFail
          ? [
              makeNotification({
                targetRoles: ['admin', 'authority'],
                targetDeptId: 'dept-phed',
                type: 'quality_test_needed',
                titleEn: seriousFail
                  ? `Serious Quality Fail: ${input.waterPointId}`
                  : `Quality Concern Logged: ${input.waterPointId}`,
                titleHi: seriousFail
                  ? `गंभीर जल गुणवत्ता विफलता: ${input.waterPointId}`
                  : `गुणवत्ता चिंता दर्ज: ${input.waterPointId}`,
                bodyEn: seriousFail
                  ? `Sample threshold exceeded at ${input.waterPointId}. Marked Critical in Priority Engine.`
                  : `Community water quality concern logged at ${input.waterPointId}.`,
                bodyHi: `${input.waterPointId} पर जल गुणवत्ता परीक्षण अपडेट किया गया।`,
                waterPointId: input.waterPointId,
                createdAt: ts,
              }),
            ]
          : [];

      setState((prev) => ({
        ...prev,
        waterPoints: nextWpStatus
          ? prev.waterPoints.map((w) =>
              w.id === input.waterPointId ? { ...w, status: nextWpStatus! } : w
            )
          : prev.waterPoints,
        qualityRecords: [record, ...prev.qualityRecords],
        notifications: [...notif, ...prev.notifications],
      }));

      if (cloudConnected && firebaseUser && isOnline) {
        void cloudAddQualityRecord({
          uid: firebaseUser.uid,
          record,
          updatedWp: nextWpStatus
            ? { id: input.waterPointId, status: nextWpStatus }
            : undefined,
          newNotifications: notif,
        }).catch((err) =>
          setCloudError(err instanceof Error ? err.message : 'Quality save error')
        );
      }

      return { ok: true as const };
    },
    [cloudConnected, currentUser, firebaseUser, isOnline, now, state.waterPoints]
  );

  const markNotificationRead = useCallback(
    (id: string) => {
      const target = state.notifications.find((n) => n.id === id);
      if (!target || target.readByUserIds.includes(currentUser.id)) return;
      const nextRead = [...target.readByUserIds, currentUser.id];
      setState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.id === id ? { ...n, readByUserIds: nextRead } : n
        ),
      }));
      if (cloudConnected && isOnline) {
        void cloudMarkNotificationRead(id, nextRead).catch((err) =>
          setCloudError(err instanceof Error ? err.message : 'Notification update error')
        );
      }
    },
    [cloudConnected, currentUser.id, isOnline, state.notifications]
  );

  const markAllNotificationsRead = useCallback(() => {
    const toUpdate = state.notifications.filter(
      (n) => !n.readByUserIds.includes(currentUser.id)
    );
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.readByUserIds.includes(currentUser.id)
          ? n
          : { ...n, readByUserIds: [...n.readByUserIds, currentUser.id] }
      ),
    }));
    if (cloudConnected && isOnline) {
      for (const n of toUpdate) {
        void cloudMarkNotificationRead(n.id, [...n.readByUserIds, currentUser.id]).catch(
          (err) =>
            setCloudError(err instanceof Error ? err.message : 'Notification update error')
        );
      }
    }
  }, [cloudConnected, currentUser.id, isOnline, state.notifications]);

  const value: JalMitraContextValue = {
    state,
    currentUser,
    portalAuthenticated,
    firebaseUser,
    authReady,
    cloudConnected,
    cloudSeeded,
    cloudBusy,
    cloudError,
    isOnline,
    offlineQueue,
    syncBanner,
    now,
    currentTime,
    priorityMap,
    sortedAssessments,
    unreadNotificationCount,
    visibleNotifications,
    loginWithCredentials,
    logoutPortal,
    connectCloudDatabase,
    disconnectCloudDatabase,
    syncSeedToCloud,
    switchUser,
    setLanguage,
    setSimulateOffline,
    advanceClockDays,
    resetClock,
    resetDemoData,
    registerWaterPoint,
    updateWaterPointDetails,
    submitComplaint,
    supportExistingComplaint,
    syncOfflineQueue,
    performTransition,
    performTransitionChain,
    requestMoreInformation,
    overridePriority,
    clearPriorityOverride,
    saveComplaintTranslation,
    addQualityRecord,
    markNotificationRead,
    markAllNotificationsRead,
  };

  return <JalMitraContext.Provider value={value}>{children}</JalMitraContext.Provider>;
};

export function useJalMitra(): JalMitraContextValue {
  const ctx = useContext(JalMitraContext);
  if (!ctx) throw new Error('useJalMitra must be used within JalMitraProvider');
  return ctx;
}
