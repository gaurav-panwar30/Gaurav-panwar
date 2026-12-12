import {
  ComplaintCategory,
  Language,
  PriorityLevel,
  WaterPointStatus,
  WaterPointType,
  WaterQualityStatus,
  WorkflowStatus,
} from '../types/jalmitra';

type Dict = Record<string, { en: string; hi: string }>;

export const DICT: Dict = {
  appName: { en: 'JalDristhi', hi: 'जलदृष्टि' },
  tagline: {
    en: 'Report. Prioritize. Repair. Verify.',
    hi: 'रिपोर्ट करें। प्राथमिकता तय करें। मरम्मत करें। सत्यापित करें।',
  },
  demoBanner: {
    en: 'DEMO PROTOTYPE — Rampur Village Data (Demo Only)',
    hi: 'डेमो प्रोटोटाइप — रामपुर ग्राम डेटा (केवल प्रदर्शन हेतु)',
  },
  navHome: { en: 'Home', hi: 'होम' },
  navMap: { en: 'Village Map', hi: 'गाँव का नक्शा' },
  navReport: { en: 'Report Issue', hi: 'शिकायत दर्ज करें' },
  navQueue: { en: 'Repair Queue', hi: 'मरम्मत कतार' },
  navMyReports: { en: 'My Reports', hi: 'मेरी शिकायतें' },
  navQuality: { en: 'Water Quality', hi: 'जल गुणवत्ता' },
  navAnalytics: { en: 'Analytics', hi: 'विश्लेषण' },
  navLogin: { en: 'Portal Login', hi: 'पोर्टल लॉगिन' },

  exploreMap: { en: 'Explore Map', hi: 'नक्शा देखें' },
  reportProblem: { en: 'Report a Problem', hi: 'समस्या की रिपोर्ट करें' },
  demoLogin: { en: 'Portal Login', hi: 'पोर्टल लॉगिन' },
  howItWorks: { en: 'How It Works', hi: 'यह कैसे काम करता है' },

  resetDemoData: { en: 'Reset demo data', hi: 'डेमो डेटा रीसेट करें' },
  demoClock: { en: 'Demo Clock', hi: 'डेमो घड़ी' },
  advance1Day: { en: '+1 Day', hi: '+1 दिन' },
  advance3Days: { en: '+3 Days', hi: '+3 दिन' },
  resetClock: { en: 'Reset Clock', hi: 'घड़ी रीसेट' },

  notifications: { en: 'Notifications', hi: 'सूचनाएं' },
  markAllRead: { en: 'Mark all read', hi: 'सभी पढ़ा हुआ चिह्नित करें' },
  noNotifications: { en: 'No notifications yet.', hi: 'अभी कोई सूचना नहीं है।' },

  offlineMode: { en: 'Offline Mode', hi: 'ऑफ़लाइन मोड' },
  onlineMode: { en: 'Online', hi: 'ऑनलाइन' },
  simulateOffline: { en: 'Simulate Offline', hi: 'ऑफ़लाइन सिमुलेट करें' },
  retrySync: { en: 'Retry Sync', hi: 'सिंक पुनः प्रयास करें' },

  selectWaterPoint: { en: 'Select Water Point', hi: 'जल स्रोत चुनें' },
  selectCategory: { en: 'Select Problem Category', hi: 'समस्या श्रेणी चुनें' },
  descriptionLabel: { en: 'Describe the problem', hi: 'समस्या का विवरण लिखें' },
  attachPhoto: { en: 'Attach Photo (optional)', hi: 'फोटो संलग्न करें (वैकल्पिक)' },
  attachGps: { en: 'Capture GPS Location (optional)', hi: 'GPS स्थान जोड़ें (वैकल्पिक)' },
  submitComplaint: { en: 'Submit Complaint', hi: 'शिकायत दर्ज करें' },
  filedOnBehalf: {
    en: 'Filed on behalf of villager',
    hi: 'ग्रामीण की ओर से दर्ज किया गया',
  },
  villagerNameLabel: {
    en: 'Villager Name (on behalf of)',
    hi: 'ग्रामीण का नाम (जिनकी ओर से रिपोर्ट है)',
  },

  aiSuggestionBadge: { en: 'AI suggestion (advisory)', hi: 'AI सुझाव (सलाहकार)' },
  aiPhotoDisclaimer: {
    en: 'AI cannot verify that a photo is genuine, recent or taken at this location.',
    hi: 'AI यह सत्यापित नहीं कर सकता कि फोटो असली है, हाल की है या इसी स्थान पर ली गई है।',
  },
  aiAutoSuggest: { en: 'AI Auto-Suggest Category', hi: 'AI श्रेणी सुझाव' },
  aiTranslateSummary: { en: 'AI Translate & Summarize', hi: 'AI अनुवाद और सारांश' },
  aiSemanticCheck: { en: 'Ask AI Duplicate Hint', hi: 'AI डुप्लिकेट संकेत पूछें' },

  duplicateDetectedTitle: {
    en: 'A similar complaint already exists for this water point',
    hi: 'इस जल स्रोत के लिए पहले से ही एक समान शिकायत मौजूद है',
  },
  supportExisting: { en: 'Support Existing', hi: 'मौजूदा शिकायत का समर्थन करें' },
  submitSeparate: { en: 'Submit Separate', hi: 'अलग शिकायत दर्ज करें' },

  verifiedWorking: { en: 'Verified Working', hi: 'सुचारू रूप से काम कर रहा है' },
  stillNotWorking: { en: 'Still Not Working', hi: 'अभी भी काम नहीं कर रहा है' },

  registerWaterPoint: {
    en: 'Click map to register new water point',
    hi: 'नया जल स्रोत जोड़ने के लिए नक्शे पर क्लिक करें',
  },
  unknownNeedsVerification: {
    en: 'Unknown - needs verification',
    hi: 'अज्ञात - सत्यापन आवश्यक है',
  },
  overdueFlag: { en: 'OVERDUE', hi: 'समय सीमा समाप्त' },
  exportCsv: { en: 'Export CSV', hi: 'CSV डाउनलोड करें' },
};

export function t(lang: Language, key: string): string {
  const entry = DICT[key];
  if (!entry) return key;
  return entry[lang] || entry.en;
}

export const CATEGORY_LABELS: Record<ComplaintCategory, { en: string; hi: string }> = {
  'No Water': { en: 'No Water', hi: 'पानी नहीं आ रहा' },
  'Pump Damaged': { en: 'Pump Damaged', hi: 'पंप क्षतिग्रस्त' },
  Leakage: { en: 'Leakage', hi: 'पानी का रिसाव' },
  'Low Supply': { en: 'Low Supply', hi: 'कम पानी / धीमा बहाव' },
  'Water Quality Concern': { en: 'Water Quality Concern', hi: 'पानी की गुणवत्ता की समस्या' },
  'Broken Tap': { en: 'Broken Tap', hi: 'टूटा हुआ नल' },
  'Mechanical Failure': { en: 'Mechanical Failure', hi: 'यांत्रिक खराबी' },
  Other: { en: 'Other', hi: 'अन्य समस्या' },
};

export const WATER_POINT_TYPE_LABELS: Record<WaterPointType, { en: string; hi: string }> = {
  hand_pump: { en: 'Hand Pump', hi: 'हैंडपंप' },
  borewell: { en: 'Borewell', hi: 'बोरवेल' },
  public_well: { en: 'Public Well', hi: 'सार्वजनिक कुआं' },
  community_tap: { en: 'Community Tap', hi: 'सामुदायिक नल' },
};

export const WATER_POINT_STATUS_LABELS: Record<WaterPointStatus, { en: string; hi: string }> = {
  working: { en: 'Working', hi: 'चालू / ठीक' },
  not_working: { en: 'Not Working', hi: 'खराब / बंद' },
  under_maintenance: { en: 'Under Maintenance', hi: 'मरम्मत जारी' },
  quality_concern: { en: 'Water Quality Concern', hi: 'गुणवत्ता चिंता' },
};

export const WORKFLOW_STATUS_LABELS: Record<WorkflowStatus, { en: string; hi: string }> = {
  Submitted: { en: 'Submitted', hi: 'दर्ज किया गया' },
  'Under Verification': { en: 'Under Verification', hi: 'सत्यापन अधीन' },
  Verified: { en: 'Verified', hi: 'सत्यापित' },
  Assigned: { en: 'Assigned', hi: 'विभाग को सौंपा गया' },
  Accepted: { en: 'Accepted', hi: 'स्वीकृत' },
  'In Progress': { en: 'In Progress', hi: 'मरम्मत प्रगति पर' },
  'Awaiting Community Verification': {
    en: 'Awaiting Community Verification',
    hi: 'ग्रामीण सत्यापन की प्रतीक्षा',
  },
  Resolved: { en: 'Resolved', hi: 'हल हो गया' },
  Rejected: { en: 'Rejected', hi: 'अस्वीकृत' },
  Duplicate: { en: 'Duplicate', hi: 'डुप्लिकेट (लिंक्ड)' },
  Reopened: { en: 'Reopened', hi: 'पुनः खोला गया' },
};

export const PRIORITY_LABELS: Record<PriorityLevel, { en: string; hi: string }> = {
  CRITICAL: { en: 'CRITICAL', hi: 'अति गंभीर (CRITICAL)' },
  HIGH: { en: 'HIGH', hi: 'उच्च (HIGH)' },
  MEDIUM: { en: 'MEDIUM', hi: 'मध्यम (MEDIUM)' },
  LOW: { en: 'LOW', hi: 'कम (LOW)' },
};

export const QUALITY_STATUS_LABELS: Record<WaterQualityStatus, { en: string; hi: string }> = {
  'Not Tested': { en: 'Not Tested', hi: 'परीक्षण नहीं हुआ' },
  'Test Due': { en: 'Test Due', hi: 'परीक्षण शेष है' },
  'Community Quality Concern': {
    en: 'Community Quality Concern',
    hi: 'ग्रामीण गुणवत्ता शिकायत',
  },
  'Verified Test Result': { en: 'Verified Test Result', hi: 'सत्यापित परीक्षण परिणाम' },
  'Requires Further Testing': {
    en: 'Requires Further Testing',
    hi: 'आगे परीक्षण आवश्यक',
  },
};
