import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AppNotification,
  Complaint,
  JalMitraStoreState,
  Role,
  SupportingReport,
  WaterPoint,
  WaterQualityRecord,
} from '../types/jalmitra';

const VILLAGE_ID = 'rampur';

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      if (Array.isArray(v)) {
        out[k] = v.map((item) =>
          item && typeof item === 'object' && !Array.isArray(item)
            ? stripUndefined(item as Record<string, unknown>)
            : item
        );
      } else if (v && typeof v === 'object' && !(v instanceof Timestamp)) {
        out[k] = stripUndefined(v as Record<string, unknown>);
      } else {
        out[k] = v;
      }
    }
  }
  return out;
}

function clampStr(val: string | undefined, max: number): string | undefined {
  if (val === undefined) return undefined;
  return val.length > max ? val.slice(0, max) : val;
}

function toWaterPointDoc(wp: WaterPoint, ownerUid: string, isNew: boolean) {
  const base: Record<string, unknown> = {
    id: wp.id,
    villageId: VILLAGE_ID,
    ownerUid,
    name: clampStr(wp.name, 160) || wp.id,
    nameHi: clampStr(wp.nameHi, 160) || wp.name,
    type: wp.type,
    ward: clampStr(wp.ward, 80) || 'Ward 1',
    landmark: clampStr(wp.landmark, 180) || 'Rampur',
    lat: wp.lat,
    lng: wp.lng,
    status: wp.status,
    alternativeSource: wp.alternativeSource,
    peopleServed: wp.peopleServed ?? null,
    installedYear: Math.round(wp.installedYear),
    registeredBy: clampStr(wp.registeredBy, 120) || 'Rampur',
    displayCreatedAt: wp.createdAt,
    updatedAt: serverTimestamp(),
  };
  if (isNew) {
    base.createdAt = serverTimestamp();
  }
  return stripUndefined(base);
}

function fromWaterPointDoc(data: Record<string, unknown>): WaterPoint {
  return {
    id: String(data.id),
    name: String(data.name || ''),
    nameHi: String(data.nameHi || data.name || ''),
    type: data.type as WaterPoint['type'],
    ward: String(data.ward || 'Ward 1'),
    landmark: String(data.landmark || 'Rampur'),
    lat: Number(data.lat),
    lng: Number(data.lng),
    status: data.status as WaterPoint['status'],
    alternativeSource: (data.alternativeSource as WaterPoint['alternativeSource']) || 'unknown',
    peopleServed:
      data.peopleServed === null || data.peopleServed === undefined
        ? null
        : Number(data.peopleServed),
    installedYear: Number(data.installedYear || 2020),
    registeredBy: String(data.registeredBy || 'Admin'),
    createdAt: Number(data.displayCreatedAt || Date.now()),
  };
}

function toComplaintDoc(c: Complaint, ownerUid: string, isNew: boolean) {
  const base: Record<string, unknown> = {
    id: c.id,
    villageId: VILLAGE_ID,
    ownerUid,
    submissionId: clampStr(c.submissionId, 128) || c.id,
    waterPointId: c.waterPointId,
    category: c.category,
    description: clampStr(c.description, 2000) || '-',
    createdByUserId: clampStr(c.createdByUserId, 64) || 'u-ravi',
    createdByName: clampStr(c.createdByName, 120) || 'User',
    createdByRole: c.createdByRole,
    filedOnBehalfOfVillager: Boolean(c.filedOnBehalfOfVillager),
    villagerName: clampStr(c.villagerName, 120),
    displayCreatedAt: c.createdAt,
    displayUpdatedAt: c.updatedAt,
    status: c.status,
    evidenceStatus: c.evidenceStatus,
    photoDataUrl: clampStr(c.photoDataUrl, 580000),
    photoHash: clampStr(c.photoHash, 128),
    gps: c.gps,
    suspiciousFlags: c.suspiciousFlags.slice(0, 20),
    independentReportCount: Math.max(1, Math.round(c.independentReportCount)),
    duplicateOfId: clampStr(c.duplicateOfId, 64),
    assignedDepartmentId: clampStr(c.assignedDepartmentId, 64),
    assignedWorkerName: clampStr(c.assignedWorkerName, 120),
    targetDate: c.targetDate,
    acceptedAt: c.acceptedAt,
    startedAt: c.startedAt,
    completedAt: c.completedAt,
    resolvedAt: c.resolvedAt,
    adminInstructions: clampStr(c.adminInstructions, 500),
    rejectionReason: clampStr(c.rejectionReason, 500),
    partsReplaced: c.partsReplaced?.slice(0, 30),
    completionReport: clampStr(c.completionReport, 1000),
    completionPhotoDataUrl: clampStr(c.completionPhotoDataUrl, 580000),
    repairHistory: c.repairHistory.slice(0, 50),
    auditLog: c.auditLog.slice(0, 100),
    priorityOverride: c.priorityOverride,
    aiResults: c.aiResults,
    updatedAt: serverTimestamp(),
  };
  if (isNew) {
    base.createdAt = serverTimestamp();
  }
  return stripUndefined(base);
}

function fromComplaintDoc(data: Record<string, unknown>): Complaint {
  return {
    id: String(data.id),
    submissionId: String(data.submissionId || data.id),
    waterPointId: String(data.waterPointId),
    category: data.category as Complaint['category'],
    description: String(data.description || ''),
    createdByUserId: String(data.createdByUserId || ''),
    createdByName: String(data.createdByName || ''),
    createdByRole: data.createdByRole as Role,
    filedOnBehalfOfVillager: Boolean(data.filedOnBehalfOfVillager),
    villagerName: data.villagerName ? String(data.villagerName) : undefined,
    createdAt: Number(data.displayCreatedAt || Date.now()),
    updatedAt: Number(data.displayUpdatedAt || Date.now()),
    status: data.status as Complaint['status'],
    evidenceStatus: data.evidenceStatus as Complaint['evidenceStatus'],
    photoDataUrl: data.photoDataUrl ? String(data.photoDataUrl) : undefined,
    photoHash: data.photoHash ? String(data.photoHash) : undefined,
    gps: data.gps as Complaint['gps'] | undefined,
    suspiciousFlags: Array.isArray(data.suspiciousFlags)
      ? (data.suspiciousFlags as string[])
      : [],
    independentReportCount: Number(data.independentReportCount || 1),
    duplicateOfId: data.duplicateOfId ? String(data.duplicateOfId) : undefined,
    assignedDepartmentId: data.assignedDepartmentId
      ? String(data.assignedDepartmentId)
      : undefined,
    assignedWorkerName: data.assignedWorkerName
      ? String(data.assignedWorkerName)
      : undefined,
    targetDate: data.targetDate ? Number(data.targetDate) : undefined,
    acceptedAt: data.acceptedAt ? Number(data.acceptedAt) : undefined,
    startedAt: data.startedAt ? Number(data.startedAt) : undefined,
    completedAt: data.completedAt ? Number(data.completedAt) : undefined,
    resolvedAt: data.resolvedAt ? Number(data.resolvedAt) : undefined,
    adminInstructions: data.adminInstructions ? String(data.adminInstructions) : undefined,
    rejectionReason: data.rejectionReason ? String(data.rejectionReason) : undefined,
    partsReplaced: Array.isArray(data.partsReplaced)
      ? (data.partsReplaced as string[])
      : undefined,
    completionReport: data.completionReport ? String(data.completionReport) : undefined,
    completionPhotoDataUrl: data.completionPhotoDataUrl
      ? String(data.completionPhotoDataUrl)
      : undefined,
    repairHistory: Array.isArray(data.repairHistory)
      ? (data.repairHistory as Complaint['repairHistory'])
      : [],
    auditLog: Array.isArray(data.auditLog)
      ? (data.auditLog as Complaint['auditLog'])
      : [],
    priorityOverride: data.priorityOverride as Complaint['priorityOverride'] | undefined,
    aiResults: data.aiResults as Complaint['aiResults'] | undefined,
  };
}

function toSupportingReportDoc(sr: SupportingReport, ownerUid: string) {
  return stripUndefined({
    id: sr.id,
    villageId: VILLAGE_ID,
    ownerUid,
    complaintId: sr.complaintId,
    waterPointId: sr.waterPointId,
    userId: clampStr(sr.userId, 64) || 'u-ravi',
    userName: clampStr(sr.userName, 120) || 'User',
    note: clampStr(sr.note, 500) || 'Confirmed issue.',
    displayCreatedAt: sr.createdAt,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

function fromSupportingReportDoc(data: Record<string, unknown>): SupportingReport {
  return {
    id: String(data.id),
    complaintId: String(data.complaintId),
    waterPointId: String(data.waterPointId),
    userId: String(data.userId),
    userName: String(data.userName),
    note: String(data.note),
    createdAt: Number(data.displayCreatedAt || Date.now()),
  };
}

function toQualityRecordDoc(q: WaterQualityRecord, ownerUid: string) {
  return stripUndefined({
    id: q.id,
    villageId: VILLAGE_ID,
    ownerUid,
    waterPointId: q.waterPointId,
    pH: q.pH,
    tds: q.tds,
    turbidity: q.turbidity,
    fluoride: q.fluoride,
    bacterialResult: q.bacterialResult,
    seriousFail: q.seriousFail,
    displayDate: q.date,
    testerName: clampStr(q.testerName, 120) || 'Tester',
    testerRole: clampStr(q.testerRole, 120) || 'Role',
    method: clampStr(q.method, 160) || 'Field Check',
    status: q.status,
    notes: clampStr(q.notes, 500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

function fromQualityRecordDoc(data: Record<string, unknown>): WaterQualityRecord {
  return {
    id: String(data.id),
    waterPointId: String(data.waterPointId),
    pH: data.pH !== undefined && data.pH !== null ? Number(data.pH) : undefined,
    tds: data.tds !== undefined && data.tds !== null ? Number(data.tds) : undefined,
    turbidity:
      data.turbidity !== undefined && data.turbidity !== null
        ? Number(data.turbidity)
        : undefined,
    fluoride:
      data.fluoride !== undefined && data.fluoride !== null
        ? Number(data.fluoride)
        : undefined,
    bacterialResult: data.bacterialResult as WaterQualityRecord['bacterialResult'],
    seriousFail:
      data.seriousFail !== undefined && data.seriousFail !== null
        ? Boolean(data.seriousFail)
        : undefined,
    date: Number(data.displayDate || Date.now()),
    testerName: String(data.testerName || ''),
    testerRole: String(data.testerRole || ''),
    method: String(data.method || ''),
    status: data.status as WaterQualityRecord['status'],
    notes: data.notes ? String(data.notes) : undefined,
  };
}

function toNotificationDoc(n: AppNotification, ownerUid: string) {
  return stripUndefined({
    id: n.id,
    villageId: VILLAGE_ID,
    ownerUid,
    targetRoles: n.targetRoles.slice(0, 10),
    targetUserId: clampStr(n.targetUserId, 64),
    targetDeptId: clampStr(n.targetDeptId, 64),
    type: clampStr(n.type, 64) || 'new_complaint',
    titleEn: clampStr(n.titleEn, 200) || 'Notification',
    titleHi: clampStr(n.titleHi, 200) || 'सूचना',
    bodyEn: clampStr(n.bodyEn, 500) || '-',
    bodyHi: clampStr(n.bodyHi, 500) || '-',
    complaintId: clampStr(n.complaintId, 64),
    waterPointId: clampStr(n.waterPointId, 64),
    displayCreatedAt: n.createdAt,
    readByUserIds: n.readByUserIds.slice(0, 50),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

function fromNotificationDoc(data: Record<string, unknown>): AppNotification {
  return {
    id: String(data.id),
    targetRoles: Array.isArray(data.targetRoles) ? (data.targetRoles as Role[]) : [],
    targetUserId: data.targetUserId ? String(data.targetUserId) : undefined,
    targetDeptId: data.targetDeptId ? String(data.targetDeptId) : undefined,
    type: data.type as AppNotification['type'],
    titleEn: String(data.titleEn || ''),
    titleHi: String(data.titleHi || ''),
    bodyEn: String(data.bodyEn || ''),
    bodyHi: String(data.bodyHi || ''),
    complaintId: data.complaintId ? String(data.complaintId) : undefined,
    waterPointId: data.waterPointId ? String(data.waterPointId) : undefined,
    createdAt: Number(data.displayCreatedAt || Date.now()),
    readByUserIds: Array.isArray(data.readByUserIds)
      ? (data.readByUserIds as string[])
      : [],
  };
}

export async function syncUserProfileDoc(
  user: User,
  portalUserId: string,
  portalRole: Role
): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: clampStr(user.email || `${user.uid}@rampur`, 200) || 'user@rampur',
        displayName: clampStr(user.displayName || 'Rampur User', 120) || 'Rampur User',
        portalUserId,
        portalRole,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: clampStr(user.displayName || 'Rampur User', 120) || 'Rampur User',
        portalUserId,
        portalRole,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function checkCloudSeeded(): Promise<{ seeded: boolean; nextComplaintSeq?: number }> {
  const path = 'meta/rampur';
  try {
    const snap = await getDoc(doc(db, 'meta', 'rampur'));
    if (!snap.exists()) return { seeded: false };
    const data = snap.data();
    return {
      seeded: true,
      nextComplaintSeq: Number(data.nextComplaintSeq || 17),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function formatCloudErrorMessage(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as {
      error?: string;
      operationType?: string;
      path?: string | null;
    };
    if (parsed && parsed.error) {
      const target = parsed.path ? ` on ${parsed.path}` : '';
      const op = parsed.operationType ? ` (${parsed.operationType}${target})` : '';
      return `${parsed.error}${op}`;
    }
  } catch {
    // not JSON, return as-is
  }
  return raw;
}

export async function seedCloudDemoData(
  uid: string,
  seedState: JalMitraStoreState,
  overwrite = false
): Promise<boolean> {
  let stepPath = 'meta/rampur';
  try {
    const metaRef = doc(db, 'meta', 'rampur');
    stepPath = 'meta/rampur (read)';
    const existingMeta = await getDoc(metaRef);
    if (existingMeta.exists() && !overwrite) {
      return false;
    }

    if (overwrite) {
      const colNames = [
        'supportingReports',
        'qualityRecords',
        'notifications',
        'complaints',
        'waterPoints',
      ];
      for (const colName of colNames) {
        stepPath = `${colName} (cleanup query)`;
        const snap = await getDocs(
          query(collection(db, colName), where('villageId', '==', VILLAGE_ID), limit(200))
        );
        if (!snap.empty) {
          stepPath = `${colName} (cleanup delete ${snap.size})`;
          try {
            const delBatch = writeBatch(db);
            for (const d of snap.docs) {
              delBatch.delete(d.ref);
            }
            await delBatch.commit();
          } catch {
            // Non-admin accounts cannot delete; remaining IDs will be skipped safely below
          }
        }
      }
      if (existingMeta.exists()) {
        stepPath = 'meta/rampur (cleanup delete)';
        try {
          await deleteDoc(metaRef);
        } catch {
          // Non-admin cannot delete meta; will update if allowed
        }
      }
    }

    // Check existing doc IDs so we never overwrite createdAt on an already-created doc
    stepPath = 'collections (check existing IDs)';
    const existingWpIds = new Set<string>();
    const existingComplaintIds = new Set<string>();
    const existingQrIds = new Set<string>();
    const existingNotifIds = new Set<string>();
    const existingSupIds = new Set<string>();

    const [wpSnap, cSnap, qrSnap, nSnap, srSnap, metaAfterCleanup] = await Promise.all([
      getDocs(query(collection(db, 'waterPoints'), where('villageId', '==', VILLAGE_ID), limit(100))),
      getDocs(query(collection(db, 'complaints'), where('villageId', '==', VILLAGE_ID), limit(150))),
      getDocs(query(collection(db, 'qualityRecords'), where('villageId', '==', VILLAGE_ID), limit(150))),
      getDocs(query(collection(db, 'notifications'), where('villageId', '==', VILLAGE_ID), limit(100))),
      getDocs(query(collection(db, 'supportingReports'), where('villageId', '==', VILLAGE_ID), limit(150))),
      getDoc(metaRef),
    ]);
    wpSnap.docs.forEach((d) => existingWpIds.add(d.id));
    cSnap.docs.forEach((d) => existingComplaintIds.add(d.id));
    qrSnap.docs.forEach((d) => existingQrIds.add(d.id));
    nSnap.docs.forEach((d) => existingNotifIds.add(d.id));
    srSnap.docs.forEach((d) => existingSupIds.add(d.id));

    // Step 1: Commit waterPoints first so subsequent exists(waterPoints/...) checks pass in 1 call
    const wpsToWrite = seedState.waterPoints.filter((wp) => !existingWpIds.has(wp.id));
    if (wpsToWrite.length > 0) {
      stepPath = `waterPoints/batch (${wpsToWrite.length})`;
      const wpBatch = writeBatch(db);
      for (const wp of wpsToWrite) {
        wpBatch.set(doc(db, 'waterPoints', wp.id), toWaterPointDoc(wp, uid, true));
      }
      await wpBatch.commit();
    }

    // Step 2: Commit complaints in chunks of 8 (each triggers 1 exists() check, well under Firestore's 20-call batch limit)
    const complaintsToWrite = seedState.complaints.filter(
      (c) => !existingComplaintIds.has(c.id)
    );
    const CHUNK_SIZE = 8;
    for (let i = 0; i < complaintsToWrite.length; i += CHUNK_SIZE) {
      const chunk = complaintsToWrite.slice(i, i + CHUNK_SIZE);
      stepPath = `complaints/batch-${i} (${chunk.map((c) => c.id).join(',')})`;
      const compBatch = writeBatch(db);
      for (const c of chunk) {
        const supCount = seedState.supportingReports.filter(
          (sr) => sr.complaintId === c.id && !existingSupIds.has(sr.id)
        ).length;
        const adjustedCount = Math.max(1, c.independentReportCount - supCount);
        compBatch.set(
          doc(db, 'complaints', c.id),
          toComplaintDoc({ ...c, independentReportCount: adjustedCount }, uid, true)
        );
      }
      await compBatch.commit();
    }

    // Step 3: Commit qualityRecords (<= 7 exists() checks) and notifications (0 checks)
    const qrsToWrite = seedState.qualityRecords.filter((q) => !existingQrIds.has(q.id));
    const notifsToWrite = seedState.notifications.filter((n) => !existingNotifIds.has(n.id));
    if (qrsToWrite.length > 0 || notifsToWrite.length > 0) {
      stepPath = `qualityRecords-notifications/batch (${qrsToWrite.length}/${notifsToWrite.length})`;
      const qnBatch = writeBatch(db);
      for (const qr of qrsToWrite) {
        qnBatch.set(doc(db, 'qualityRecords', qr.id), toQualityRecordDoc(qr, uid));
      }
      for (const notif of notifsToWrite) {
        qnBatch.set(doc(db, 'notifications', notif.id), toNotificationDoc(notif, uid));
      }
      await qnBatch.commit();
    }

    // Step 4: Commit supportingReports + atomic parent count increment
    const srsToWrite = seedState.supportingReports.filter((sr) => !existingSupIds.has(sr.id));
    if (srsToWrite.length > 0) {
      stepPath = `supportingReports/batch (${srsToWrite.length})`;
      const supBatch = writeBatch(db);
      const countDeltas: Record<string, number> = {};
      for (const sr of srsToWrite) {
        supBatch.set(doc(db, 'supportingReports', sr.id), toSupportingReportDoc(sr, uid));
        countDeltas[sr.complaintId] = (countDeltas[sr.complaintId] || 0) + 1;
      }
      for (const [compId, delta] of Object.entries(countDeltas)) {
        const comp = seedState.complaints.find((c) => c.id === compId);
        if (comp) {
          const baseCount = Math.max(1, comp.independentReportCount - delta);
          supBatch.update(doc(db, 'complaints', compId), {
            independentReportCount: baseCount + delta,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await supBatch.commit();
    }

    // Step 5: Write meta/rampur sentinel last
    stepPath = 'meta/rampur (finalize)';
    if (!metaAfterCleanup.exists()) {
      await setDoc(metaRef, {
        id: 'rampur',
        villageId: VILLAGE_ID,
        seededByUid: uid,
        nextComplaintSeq: seedState.nextComplaintSeq,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(metaRef, {
        nextComplaintSeq: seedState.nextComplaintSeq,
        updatedAt: serverTimestamp(),
      });
    }

    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, stepPath);
  }
}

export function subscribeVillageCollections(callbacks: {
  onWaterPoints: (items: WaterPoint[]) => void;
  onComplaints: (items: Complaint[]) => void;
  onSupportingReports: (items: SupportingReport[]) => void;
  onQualityRecords: (items: WaterQualityRecord[]) => void;
  onNotifications: (items: AppNotification[]) => void;
  onMetaSeq: (seq: number) => void;
}): () => void {
  const unsubs: Array<() => void> = [];

  unsubs.push(
    onSnapshot(
      query(collection(db, 'waterPoints'), where('villageId', '==', VILLAGE_ID), limit(100)),
      (snap) => {
        if (!snap.empty) {
          callbacks.onWaterPoints(
            snap.docs.map((d) => fromWaterPointDoc(d.data() as Record<string, unknown>))
          );
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'waterPoints')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'complaints'), where('villageId', '==', VILLAGE_ID), limit(150)),
      (snap) => {
        if (!snap.empty) {
          const items = snap.docs
            .map((d) => fromComplaintDoc(d.data() as Record<string, unknown>))
            .sort((a, b) => b.createdAt - a.createdAt);
          callbacks.onComplaints(items);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'complaints')
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'supportingReports'),
        where('villageId', '==', VILLAGE_ID),
        limit(150)
      ),
      (snap) => {
        callbacks.onSupportingReports(
          snap.docs.map((d) => fromSupportingReportDoc(d.data() as Record<string, unknown>))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'supportingReports')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'qualityRecords'), where('villageId', '==', VILLAGE_ID), limit(150)),
      (snap) => {
        if (!snap.empty) {
          callbacks.onQualityRecords(
            snap.docs
              .map((d) => fromQualityRecordDoc(d.data() as Record<string, unknown>))
              .sort((a, b) => b.date - a.date)
          );
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'qualityRecords')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'notifications'), where('villageId', '==', VILLAGE_ID), limit(100)),
      (snap) => {
        callbacks.onNotifications(
          snap.docs
            .map((d) => fromNotificationDoc(d.data() as Record<string, unknown>))
            .sort((a, b) => b.createdAt - a.createdAt)
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    )
  );

  unsubs.push(
    onSnapshot(
      doc(db, 'meta', 'rampur'),
      (snap) => {
        if (snap.exists()) {
          const seq = Number(snap.data().nextComplaintSeq);
          if (seq > 0) callbacks.onMetaSeq(seq);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'meta/rampur')
    )
  );

  return () => {
    for (const unsub of unsubs) unsub();
  };
}

export async function cloudCreateWaterPoint(wp: WaterPoint, uid: string): Promise<void> {
  const path = `waterPoints/${wp.id}`;
  try {
    await setDoc(doc(db, 'waterPoints', wp.id), toWaterPointDoc(wp, uid, true));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function cloudUpdateWaterPoint(
  wpId: string,
  patch: Partial<Pick<WaterPoint, 'status' | 'alternativeSource' | 'peopleServed'>>
): Promise<void> {
  const path = `waterPoints/${wpId}`;
  try {
    await updateDoc(doc(db, 'waterPoints', wpId), {
      ...stripUndefined(patch as Record<string, unknown>),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cloudCommitNewComplaint(params: {
  uid: string;
  complaint: Complaint;
  nextSeq: number;
  updatedWp?: { id: string; status: WaterPoint['status'] };
  newQualityRecord?: WaterQualityRecord;
  newNotifications: AppNotification[];
}): Promise<void> {
  const path = `complaints/${params.complaint.id}`;
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'complaints', params.complaint.id),
      toComplaintDoc(params.complaint, params.uid, true)
    );
    batch.update(doc(db, 'meta', 'rampur'), {
      nextComplaintSeq: params.nextSeq,
      updatedAt: serverTimestamp(),
    });
    if (params.updatedWp) {
      batch.update(doc(db, 'waterPoints', params.updatedWp.id), {
        status: params.updatedWp.status,
        updatedAt: serverTimestamp(),
      });
    }
    if (params.newQualityRecord) {
      batch.set(
        doc(db, 'qualityRecords', params.newQualityRecord.id),
        toQualityRecordDoc(params.newQualityRecord, params.uid)
      );
    }
    for (const notif of params.newNotifications) {
      batch.set(doc(db, 'notifications', notif.id), toNotificationDoc(notif, params.uid));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cloudSupportExistingComplaint(params: {
  uid: string;
  supportingReport: SupportingReport;
  updatedComplaint: Complaint;
  notification: AppNotification;
}): Promise<void> {
  const path = `supportingReports/${params.supportingReport.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'complaints', params.updatedComplaint.id), {
      independentReportCount: params.updatedComplaint.independentReportCount,
      auditLog: params.updatedComplaint.auditLog.slice(0, 100),
      displayUpdatedAt: params.updatedComplaint.updatedAt,
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'supportingReports', params.supportingReport.id),
      toSupportingReportDoc(params.supportingReport, params.uid)
    );
    batch.set(
      doc(db, 'notifications', params.notification.id),
      toNotificationDoc(params.notification, params.uid)
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cloudApplyTransition(params: {
  uid: string;
  updatedComplaint: Complaint;
  originalComplaintUpdated?: Complaint;
  updatedWp?: { id: string; status: WaterPoint['status'] };
  newNotifications: AppNotification[];
}): Promise<void> {
  const path = `complaints/${params.updatedComplaint.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(
      doc(db, 'complaints', params.updatedComplaint.id),
      stripUndefined({
        status: params.updatedComplaint.status,
        evidenceStatus: params.updatedComplaint.evidenceStatus,
        assignedDepartmentId: params.updatedComplaint.assignedDepartmentId,
        assignedWorkerName: params.updatedComplaint.assignedWorkerName,
        targetDate: params.updatedComplaint.targetDate,
        acceptedAt: params.updatedComplaint.acceptedAt,
        startedAt: params.updatedComplaint.startedAt,
        completedAt: params.updatedComplaint.completedAt,
        resolvedAt: params.updatedComplaint.resolvedAt,
        adminInstructions: clampStr(params.updatedComplaint.adminInstructions, 500),
        rejectionReason: clampStr(params.updatedComplaint.rejectionReason, 500),
        duplicateOfId: clampStr(params.updatedComplaint.duplicateOfId, 64),
        partsReplaced: params.updatedComplaint.partsReplaced?.slice(0, 30),
        completionReport: clampStr(params.updatedComplaint.completionReport, 1000),
        completionPhotoDataUrl: clampStr(
          params.updatedComplaint.completionPhotoDataUrl,
          580000
        ),
        repairHistory: params.updatedComplaint.repairHistory.slice(0, 50),
        auditLog: params.updatedComplaint.auditLog.slice(0, 100),
        displayUpdatedAt: params.updatedComplaint.updatedAt,
        updatedAt: serverTimestamp(),
      })
    );

    if (params.originalComplaintUpdated) {
      batch.update(doc(db, 'complaints', params.originalComplaintUpdated.id), {
        independentReportCount: params.originalComplaintUpdated.independentReportCount,
        auditLog: params.originalComplaintUpdated.auditLog.slice(0, 100),
        displayUpdatedAt: params.originalComplaintUpdated.updatedAt,
        updatedAt: serverTimestamp(),
      });
    }

    if (params.updatedWp) {
      batch.update(doc(db, 'waterPoints', params.updatedWp.id), {
        status: params.updatedWp.status,
        updatedAt: serverTimestamp(),
      });
    }

    for (const notif of params.newNotifications) {
      batch.set(doc(db, 'notifications', notif.id), toNotificationDoc(notif, params.uid));
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cloudUpdatePriorityOverride(params: {
  complaintId: string;
  priorityOverride: Complaint['priorityOverride'] | null;
  auditLog: Complaint['auditLog'];
  displayUpdatedAt: number;
}): Promise<void> {
  const path = `complaints/${params.complaintId}`;
  try {
    await updateDoc(doc(db, 'complaints', params.complaintId), {
      priorityOverride: params.priorityOverride
        ? stripUndefined(params.priorityOverride as unknown as Record<string, unknown>)
        : null,
      auditLog: params.auditLog.slice(0, 100),
      displayUpdatedAt: params.displayUpdatedAt,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cloudSaveTranslation(
  complaintId: string,
  aiResults: Complaint['aiResults']
): Promise<void> {
  const path = `complaints/${complaintId}`;
  try {
    await updateDoc(doc(db, 'complaints', complaintId), {
      aiResults: aiResults ? stripUndefined(aiResults as Record<string, unknown>) : null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cloudAddQualityRecord(params: {
  uid: string;
  record: WaterQualityRecord;
  updatedWp?: { id: string; status: WaterPoint['status'] };
  newNotifications: AppNotification[];
}): Promise<void> {
  const path = `qualityRecords/${params.record.id}`;
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'qualityRecords', params.record.id),
      toQualityRecordDoc(params.record, params.uid)
    );
    if (params.updatedWp) {
      batch.update(doc(db, 'waterPoints', params.updatedWp.id), {
        status: params.updatedWp.status,
        updatedAt: serverTimestamp(),
      });
    }
    for (const notif of params.newNotifications) {
      batch.set(doc(db, 'notifications', notif.id), toNotificationDoc(notif, params.uid));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function cloudMarkNotificationRead(
  notifId: string,
  readByUserIds: string[]
): Promise<void> {
  const path = `notifications/${notifId}`;
  try {
    await updateDoc(doc(db, 'notifications', notifId), {
      readByUserIds: readByUserIds.slice(0, 50),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
