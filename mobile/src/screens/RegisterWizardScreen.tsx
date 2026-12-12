import { isRetiredInterest } from '../utils/interests';
import { appErrorMessage, reportAppFailure } from '../utils/appFailure';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { HeaderBackButton } from '@react-navigation/elements';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { AppStackParamList, AuthStackParamList, RegisterStackParamList } from '../navigation/types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { requestOtp, verifyOtp } from '../api/auth';
import { getToken, isApiError, isUnauthorized } from '../api/client';
import {
  completeRegistration,
  fetchRegisterMeta,
  preparePhotosForSubmit,
  RegisterPayload,
} from '../api/register';
import { Button } from '../components/Button';
import { DobPicker } from '../components/DobPicker';
import { Dropdown } from '../components/Dropdown';
import { FaceMaskOverlay } from '../components/FaceMaskOverlay';
import { DualAgeStepper, RangeStepper } from '../components/RangeStepper';
import { KeyboardScrollView } from '../components/KeyboardScrollView';
import { Loading } from '../components/Loading';
import { MultiSelectDropdown } from '../components/MultiSelectDropdown';
import { OtpInput } from '../components/OtpInput';
import { PhotoAdjustModal } from '../components/PhotoAdjustModal';
import { defaultMaskLayout, PublicMaskPreview } from '../components/PublicMaskPreview';
import { Surface } from '../components/Surface';
import { LEGAL_DOCS, type LegalDocKey } from '../content/legalDocs';
import { useAuth } from '../context/AuthContext';
import { requestOpenLogin } from '../navigation/authEntry';
import type { MaskLayout, RegisterMeta, UserProfile } from '../types';
import { isDefaultProfilePhoto } from '../utils/profilePhotos';
import { colors, shared, spacing } from '../theme/styles';

const STEP_WINDOW = 3;
const STEP_DOT_SLOT = 86;

const BANK_OPTIONS = [
  'SBI',
  'HDFC Bank',
  'ICICI Bank',
  'Axis Bank',
  'Kotak Mahindra Bank',
  'Bank of Baroda',
  'Punjab National Bank',
  'Canara Bank',
  'Union Bank of India',
  'Indian Bank',
  'Bank of India',
  'Yes Bank',
  'IDFC FIRST Bank',
  'IndusInd Bank',
  'Federal Bank',
  'South Indian Bank',
];

const EMAIL_AGREEMENTS: { key: LegalDocKey; label: string }[] = [
  { key: 'terms', label: 'Terms' },
  { key: 'privacy', label: 'Privacy' },
  { key: 'payment', label: 'Payment' },
  { key: 'refund', label: 'Refunds' },
  { key: 'guidelines', label: 'Guidelines' },
  { key: 'safety', label: 'Safety' },
];

const DRAFT_KEY = 'ixoya_register_draft';
type RegistrationDraft = { form: FormState; stepIndex: number; resumeStepIndex?: number | null; version?: number };

function restoreDraftStep(index: number, draft: RegistrationDraft) {
  return !draft.version && draft.form.gender !== 'Man' && index > 5 ? index - 1 : index;
}
let draftWrite = Promise.resolve();
let latestDraft: RegistrationDraft | null | undefined;

function writeRegistrationDraft(draft: RegistrationDraft) {
  const current = { ...draft, version: 2 };
  latestDraft = current;
  draftWrite = draftWrite.then(() => {
    if (latestDraft === current) return AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(current));
  })
    .catch(() => undefined);
  return draftWrite;
}

async function clearRegistrationDraft() {
  latestDraft = null;
  draftWrite = draftWrite.then(() => AsyncStorage.removeItem(DRAFT_KEY)).catch(() => undefined);
  await draftWrite;
}
const MAX_PHOTOS = 2;

type Gender = 'Woman' | 'Man';
type StepKey =
  | 'basics'
  | 'code'
  | 'gender'
  | 'language'
  | 'earn'
  | 'talk'
  | 'profile'
  | 'interests'
  | 'preferences'
  | 'photos'
  | 'review';

const LANGUAGE_CARDS: { name: string; native: string; glyph: string }[] = [
  { name: 'Malayalam', native: 'മലയാളം', glyph: 'മ' },
  { name: 'Hindi', native: 'हिंदी', glyph: 'ह' },
  { name: 'Kannada', native: 'ಕನ್ನಡ', glyph: 'ಕ' },
  { name: 'Tamil', native: 'தமிழ்', glyph: 'த' },
  { name: 'English', native: 'English', glyph: 'E' },
];

function defaultDisplayName(email: string) {
  const local = email.split('@')[0] || 'Member';
  return local.replace(/[._+]+/g, ' ').trim().slice(0, 24) || 'Member';
}

type FieldErrors = Record<string, string>;

type FormState = {
  email: string;
  phoneCode: string;
  phone: string;
  dob: string;
  gender: Gender | '';
  earningJoined: boolean | null;
  /** Add or edit bank details on this step, or defer them. */
  bankTiming: 'now' | 'later' | null;
  legalName: string;
  bankName: string;
  accountNumber: string;
  ifsc: string;
  bankPhone: string;
  displayName: string;
  country: string;
  state: string;
  district: string;
  languages: string[];
  education: string;
  occupation: string;
  maritalStatus: string;
  bio: string;
  interests: string[];
  ageMin: number;
  ageMax: number;
  distance: number;
  prefLanguages: string[];
  prefEducation: string;
  prefMarital: string;
  chat: boolean;
  voice: boolean;
  video: boolean;
  videoStyle: 'mask' | 'open' | '';
  talkPlan: string;
  photos: string[];
  photoChoice: "add" | "dummy" | null;
  maskOn: boolean;
  maskLayout: MaskLayout;
  maskLayouts: MaskLayout[];
  termsAccepted: boolean;
};

const initialForm: FormState = {
  email: '',
  phoneCode: '+91',
  phone: '',
  dob: '',
  gender: '',
  earningJoined: null,
  bankTiming: null,
  legalName: '',
  bankName: '',
  accountNumber: '',
  ifsc: '',
  bankPhone: '',
  displayName: '',
  country: 'India',
  state: '',
  district: '',
  languages: [],
  education: '',
  occupation: '',
  maritalStatus: '',
  bio: '',
  interests: [],
  ageMin: 24,
  ageMax: 36,
  distance: 50,
  prefLanguages: [],
  prefEducation: 'Any',
  prefMarital: 'Any',
  chat: true,
  voice: true,
  video: true,
  videoStyle: 'open',
  talkPlan: '',
  photos: [],
  photoChoice: null,
  maskOn: false,
  maskLayout: { ...defaultMaskLayout },
  maskLayouts: [{ ...defaultMaskLayout }],
  termsAccepted: false,
};

function normalizeOneMaskLayout(raw: unknown): MaskLayout | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as MaskLayout;
  if (typeof o.cx !== 'number' || typeof o.cy !== 'number' || typeof o.scale !== 'number') {
    return null;
  }
  return {
    cx: Math.min(0.92, Math.max(0.08, o.cx)),
    cy: Math.min(0.92, Math.max(0.08, o.cy)),
    scale: Math.min(1.7, Math.max(0.65, o.scale)),
  };
}

function readMaskLayouts(u: UserProfile, photoCount = 3): MaskLayout[] {
  const fromProfile = Array.isArray(u.maskLayouts) ? u.maskLayouts : null;
  const fromSettings = Array.isArray(u.settings?.maskLayouts)
    ? (u.settings.maskLayouts as MaskLayout[])
    : null;
  const list = fromProfile || fromSettings;
  const out: MaskLayout[] = [];
  if (list) {
    for (const item of list) {
      const one = normalizeOneMaskLayout(item);
      if (one) out.push(one);
    }
  }
  if (out.length < 1) {
    const legacy =
      normalizeOneMaskLayout(u.maskLayout) ||
      normalizeOneMaskLayout(u.settings?.maskLayout) ||
      { ...defaultMaskLayout };
    out.push(legacy);
  }
  while (out.length < Math.max(photoCount, 1)) {
    out.push({ ...defaultMaskLayout });
  }
  return out.slice(0, MAX_PHOTOS);
}

function readMaskLayout(u: UserProfile): MaskLayout {
  return readMaskLayouts(u, 1)[0] || { ...defaultMaskLayout };
}

function padMaskLayouts(layouts: MaskLayout[], count: number): MaskLayout[] {
  const next = layouts.slice(0, MAX_PHOTOS);
  while (next.length < Math.max(count, 1)) next.push({ ...defaultMaskLayout });
  return next.slice(0, MAX_PHOTOS);
}

function stepsFor(
  gender: Gender | '',
  opts: { edit?: boolean } = {},
): { key: StepKey; label: string }[] {
  const { edit = false } = opts;
  let list: { key: StepKey; label: string }[] = [
    { key: 'basics', label: 'Email' },
    { key: 'code', label: 'Email code' },
    { key: 'gender', label: 'Gender' },
    { key: 'profile', label: 'About' },
    { key: 'photos', label: 'Photos' },
    { key: 'language', label: 'Language' },
  ];
  if (gender === 'Woman') {
    list = [
      ...list,
      { key: 'earn', label: 'Payout' },
      { key: 'talk', label: 'Talk' },
    ];
  }
  if (edit) {
    // Gender is locked after first save — hide email/OTP/gender on edit.
    list = list.filter(
      (s) => s.key !== 'basics' && s.key !== 'code' && s.key !== 'gender',
    );
  }
  return list;
}

function dobFromAge(age: number): string {
  const n = Math.min(70, Math.max(18, Math.round(age) || 25));
  const d = new Date();
  d.setFullYear(d.getFullYear() - n);
  return d.toISOString().slice(0, 10);
}

function ageFromDob(dob: string): number {
  if (!dob) return 0;
  const born = new Date(dob);
  if (Number.isNaN(born.getTime())) return 0;
  const now = new Date();
  let age = now.getFullYear() - born.getFullYear();
  const m = now.getMonth() - born.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < born.getDate())) age -= 1;
  return age;
}

function formFromUser(u: UserProfile): FormState {
  const gender: Gender | '' = u.gender === 'Woman' || u.gender === 'Man' ? u.gender : '';
  const savedPhotos = (u.photos || []).filter((photo) => !isDefaultProfilePhoto(photo));
  return {
    ...initialForm,
    email: u.email || '',
    phoneCode: u.phoneCode || '+91',
    phone: u.phone || '',
    dob: u.dob || '',
    gender,
    earningJoined: u.earningJoined ?? null,
    bankTiming: null,
    legalName: u.legalName || '',
    bankName: u.bankName || '',
    accountNumber: u.accountNumber || '',
    ifsc: u.ifsc || '',
    bankPhone: u.bankPhone || '',
    displayName: u.name || '',
    country: u.country || 'India',
    state: u.state || '',
    district: u.district || u.city || '',
    languages: u.languages || [],
    education: u.education || '',
    occupation: u.occupation || u.job || '',
    maritalStatus: u.maritalStatus || '',
    bio: u.bio || '',
    interests: (u.interests || []).filter(interest => !isRetiredInterest(interest)),
    ageMin: u.ageMin ?? 24,
    ageMax: u.ageMax ?? 36,
    distance: u.prefDistance ?? 50,
    prefLanguages: u.prefLanguages || [],
    prefEducation: u.prefEducation || 'Any',
    prefMarital: u.prefMarital || 'Any',
    chat: u.chat ?? true,
    voice: u.voice ?? true,
    video: u.video ?? true,
    videoStyle:
      u.videoStyle === 'open' || u.videoStyle === 'mask'
        ? u.videoStyle
        : u.video === false
          ? ''
          : 'open',
    photos: savedPhotos,
    photoChoice: savedPhotos.length ? 'add' : 'dummy',
    maskOn: u.maskOn ?? (u.videoStyle === 'mask'),
    maskLayout: readMaskLayout(u),
    maskLayouts: readMaskLayouts(u, savedPhotos.length || 1),
    termsAccepted: true,
    talkPlan: u.talkPlan || '',
  };
}

export function RegisterWizardScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList & AuthStackParamList & RegisterStackParamList>>();
  const route = useRoute();
  const isEdit = route.name === 'EditProfile';
  const initialStepKey =
    isEdit && route.params && typeof route.params === 'object' && 'initialStep' in route.params
      ? (route.params as { initialStep?: string }).initialStep
      : undefined;
  const insets = useSafeAreaInsets();
  const { setSession, setUser, token, user, logout, refresh } = useAuth();
  const stepScrollRef = useRef<ScrollViewInstance | null>(null);
  const formScrollRef = useRef<ScrollViewInstance>(null);
  const maskSectionRef = useRef<React.ComponentRef<typeof View>>(null);
  const revealMaskAfterCrop = useRef(false);
  const stepStripWidth = useRef(0);
  const [meta, setMeta] = useState<RegisterMeta | null>(null);
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState('');
  const [metaAttempt, setMetaAttempt] = useState(0);
  const [form, setForm] = useState<FormState>(initialForm);
  const [stepIndex, setStepIndex] = useState(0);
  /** Highest step index reached (registration). Edit mode unlocks completed steps. */
  const [maxReached, setMaxReached] = useState(0);
  const [otp, setOtp] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [legalKey, setLegalKey] = useState<LegalDocKey | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [notifPromptVisible, setNotifPromptVisible] = useState(false);
  const [boot, setBoot] = useState(true);
  const [done, setDone] = useState(false);
  const [otpHint, setOtpHint] = useState('');
  /** Once user continues past gender (or edits a saved profile), gender cannot change. */
  const [genderLocked, setGenderLocked] = useState(false);
  const [adjustSrc, setAdjustSrc] = useState<string | null>(null);
  const [adjustReplaceIndex, setAdjustReplaceIndex] = useState<number | null>(null);
  const [adjustTitle, setAdjustTitle] = useState('Frame your photo');
  const otpAutoTried = useRef('');
  const resumeAfterOtp = useRef<number | null>(null);
  const sessionHandoff = useRef(false);
  const submitting = useRef(false);
  const preparedPhotos = useRef<{
    source: string[];
    bearer: string;
    result: Awaited<ReturnType<typeof preparePhotosForSubmit>>;
  } | null>(null);
  const [submissionFailed, setSubmissionFailed] = useState(false);
  const editHydrated = useRef<number | null>(null);
  const pendingPhotoQueue = useRef<string[]>([]);
  const appliedInitialStep = useRef(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  const steps = useMemo(() => stepsFor(form.gender, { edit: isEdit }), [form.gender, isEdit]);
  const safeStepIndex = Math.min(Math.max(stepIndex, 0), Math.max(steps.length - 1, 0));
  const firstProfileStep = Math.max(0, steps.findIndex((entry) => entry.key === 'gender'));
  const step = steps[safeStepIndex]?.key ?? (isEdit ? 'profile' : 'basics');
  const revealMaskSection = useCallback(() => {
    if (!revealMaskAfterCrop.current) return;
    const scroll = formScrollRef.current;
    const content = scroll?.getInnerViewRef();
    if (!scroll || !content) return;
    maskSectionRef.current?.measureLayout(content, (_x, y) => {
      if (!revealMaskAfterCrop.current) return;
      revealMaskAfterCrop.current = false;
      scroll.scrollTo({ y: Math.max(0, y - spacing.sm), animated: true });
    });
  }, []);

  useEffect(() => {
    if (step !== 'photos') {
      revealMaskAfterCrop.current = false;
      return;
    }
    if (adjustSrc !== null || !revealMaskAfterCrop.current) return;
    const frame = requestAnimationFrame(revealMaskSection);
    return () => cancelAnimationFrame(frame);
  }, [adjustSrc, form.photos, revealMaskSection, step]);

  const advancePastCode = useCallback(() => {
    const list = stepsFor(form.gender, { edit: isEdit });
    const codeIdx = list.findIndex((s) => s.key === 'code');
    if (codeIdx < 0) return;
    // Gender not chosen yet → only Basics+Code exist; return to Basics (email stays verified).
    if (codeIdx + 1 >= list.length) {
      setStepIndex(0);
      return;
    }
    const resumeAt = resumeAfterOtp.current;
    resumeAfterOtp.current = null;
    setStepIndex((i) => (i <= codeIdx ? Math.max(codeIdx + 1, resumeAt ?? 0) : i));
  }, [form.gender, isEdit]);

  // Keep stepIndex in range when the step list shrinks/grows (e.g. gender change).
  useEffect(() => {
    if (stepIndex > steps.length - 1) {
      setStepIndex(Math.max(0, steps.length - 1));
    }
  }, [steps.length, stepIndex]);

  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onShow = Keyboard.addListener(showEvt, () => {
      setKeyboardVisible(true);
    });
    const onHide = Keyboard.addListener(hideEvt, () => {
      setKeyboardVisible(false);
    });
    return () => {
      onShow.remove();
      onHide.remove();
    };
  }, []);

  // Jump to Photos (or other) when opened from Profile → Photos & privacy.
  useEffect(() => {
    if (!isEdit || boot || !initialStepKey) return;
    const idx = steps.findIndex((s) => s.key === initialStepKey);
    if (idx < 0) return;
    setStepIndex(idx);
    setMaxReached((m) => Math.max(m, idx));
    appliedInitialStep.current = true;
  }, [isEdit, boot, initialStepKey, steps]);

  useEffect(() => {
    let active = true;
    async function loadMeta() {
      try {
        const data = await fetchRegisterMeta();
        if (active) setMeta(data);
      } catch (reason) {
        if (active) {
          setMetaError(appErrorMessage(reason, 'Could not load profile options.'));
        }
      } finally {
        if (active) setMetaLoading(false);
      }
    }
    void loadMeta();
    return () => { active = false; };
  }, [metaAttempt]);

  useEffect(() => {
    if ((token && !user) || (isEdit && editHydrated.current === user?.id)) return;
    let active = true;
    (async () => {
      let nextForm = initialForm;
      let nextStep = 0;
      let nextVerified = false;

      if (isEdit && user?.registrationComplete) {
        if (editHydrated.current !== user.id) {
          editHydrated.current = user.id;
          nextForm = formFromUser(user);
          nextVerified = true;
          setGenderLocked(true);
          const list = stepsFor(nextForm.gender, { edit: true });
          const requested =
            initialStepKey && list.findIndex((s) => s.key === initialStepKey) >= 0
              ? list.findIndex((s) => s.key === initialStepKey)
              : -1;
          if (requested >= 0) {
            nextStep = requested;
            appliedInitialStep.current = true;
          } else {
            const profileIdx = list.findIndex((s) => s.key === 'profile');
            nextStep = profileIdx >= 0 ? profileIdx : 0;
          }
        }
      } else {
        try {
          await draftWrite;
          const raw = latestDraft === undefined ? await AsyncStorage.getItem(DRAFT_KEY) : null;
          if (!active) return;
          const draft = latestDraft === undefined ? (raw ? JSON.parse(raw) : null) : latestDraft;
          if (draft) {
            const draftEmail = String(draft.form?.email || '').trim().toLowerCase();
            if (draft.form && (!token || draftEmail === user?.email?.trim().toLowerCase())) {
              nextForm = {
                ...initialForm,
                ...draft.form,
                photos: draft.form.photosChoice === 'skip' ? [] : (draft.form.photos || []),
                photoChoice: draft.form.photoChoice ?? (draft.form.photosChoice === 'skip' ? 'dummy' : (draft.form.photos?.length ? 'add' : null)),
                maskOn: draft.form.maskOn ?? false,
                maskLayout: draft.form.maskLayout ?? { ...defaultMaskLayout },
                maskLayouts: padMaskLayouts(
                  draft.form.maskLayouts ?? [draft.form.maskLayout ?? { ...defaultMaskLayout }],
                  (draft.form.photos || []).length || 1,
                ),
              };
            }
            if (!token || draftEmail === user?.email?.trim().toLowerCase()) {
              if (Number.isInteger(draft.stepIndex)) nextStep = restoreDraftStep(draft.stepIndex, draft);
              resumeAfterOtp.current = Number.isInteger(draft.resumeStepIndex) ? restoreDraftStep(draft.resumeStepIndex, draft) : null;
            }
          }
        } catch {
          /* ignore */
        }

        // OTP verify sets a Sanctum token and remounts this wizard under RegisterFlow.
        // Treat an existing session for this email as already verified and skip Code.
        const sessionEmail = (user?.email || '').toLowerCase();
        const formEmail = (nextForm.email || '').trim().toLowerCase();
        if (token && sessionEmail && (!formEmail || sessionEmail === formEmail)) {
          nextVerified = true;
          if (!nextForm.email) nextForm = { ...nextForm, email: user!.email };
          const list = stepsFor(nextForm.gender);
          const codeIdx = list.findIndex((s) => s.key === 'code');
          if (codeIdx >= 0 && nextStep <= codeIdx) {
            nextStep = Math.max(codeIdx + 1, resumeAfterOtp.current ?? 0);
          }
          resumeAfterOtp.current = null;
        } else {
          const codeIdx = stepsFor(nextForm.gender).findIndex((entry) => entry.key === 'code');
          if (nextStep > codeIdx) {
            resumeAfterOtp.current = nextStep;
            nextStep = codeIdx;
          }
        }
      }

      const hydratedSteps = stepsFor(nextForm.gender, { edit: isEdit });
      nextStep = Math.min(Math.max(nextStep, 0), Math.max(hydratedSteps.length - 1, 0));

      if (!active) return;
      setForm(nextForm);
      setStepIndex(nextStep);
      setMaxReached(nextStep);
      setVerifiedEmail(nextVerified);
      setOtp('');
      sessionHandoff.current = false;
      setBoot(false);
    })();
    return () => { active = false; };
    // Rehydrate only on account or edit-mode changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, token, user?.id]);

  useEffect(() => {
    if (boot || isEdit || sessionHandoff.current || (token && !user)) return;
    void writeRegistrationDraft({ form, stepIndex, resumeStepIndex: resumeAfterOtp.current }).catch(() => undefined);
  }, [form, stepIndex, boot, isEdit, token, user]);

  const patch = (partial: Partial<FormState>) => {
    setForm((f) => ({ ...f, ...partial }));
    setFieldErrors((errs) => {
      const next = { ...errs };
      Object.keys(partial).forEach((k) => {
        delete next[k];
      });
      return next;
    });
  };

  const setErrors = (errs: FieldErrors | ((prev: FieldErrors) => FieldErrors)) => {
    setFieldErrors((prev) => {
      const next = typeof errs === 'function' ? errs(prev) : errs;
      setError(Object.values(next)[0] || '');
      return next;
    });
    return false;
  };

  const stepErrorsFor = useCallback(
    (key: StepKey, state: FormState = form): FieldErrors => {
      const errs: FieldErrors = {};
      switch (key) {
        case 'basics': {
          if (!state.email.includes('@')) errs.email = 'Enter a valid email.';
          if (!state.termsAccepted) {
            errs.termsAccepted = 'Please agree to the Terms & Conditions to continue.';
          }
          break;
        }
        case 'code':
          if (!verifiedEmail && otp.length !== 4) errs.otp = 'Enter the 4-digit email code.';
          break;
        case 'gender':
          if (!state.gender) errs.gender = 'Choose Male or Female.';
          break;
        case 'profile': {
          if (state.displayName.trim().length < 2) {
            errs.displayName = 'Enter your name.';
          }
          const age = ageFromDob(state.dob);
          if (!state.dob || age < 18 || age > 70) {
            errs.dob = 'Enter your date of birth. You must be 18 or older to register.';
          }
          if (!state.occupation) errs.occupation = 'Select your profession.';
          if (!state.maritalStatus) errs.maritalStatus = 'Select your marital status.';
          if (state.interests.length < 1) {
            errs.interests = 'Pick at least one interest.';
          }
          break;
        }
        case 'photos':
          if (!state.photoChoice) errs.photoChoice = 'Choose Add photos or Use dummy photo.';
          else if (state.photoChoice === 'add' && !state.photos.length) errs.photos = 'Add a photo or choose Use dummy photo.';
          break;
        case 'language':
          if (state.languages.length < 1) errs.languages = 'Pick at least one language.';
          break;
        case 'earn':
          if (state.bankTiming !== 'later') {
            if (state.legalName.trim().length < 3) {
              errs.legalName = 'Enter account holder name.';
            }
            if (state.bankName.trim().length < 3) errs.bankName = 'Enter bank name.';
            if (state.accountNumber.trim().length < 9) {
              errs.accountNumber = 'Enter account number.';
            }
            if (state.ifsc.trim().length < 4) errs.ifsc = 'Enter IFSC.';
            const bankPhone = state.bankPhone.trim();
            if (bankPhone && !/^\+?[0-9]{7,15}$/.test(bankPhone.replace(/[\s()-]+/g, ''))) {
              errs.bankPhone = 'Enter a phone number with 7 to 15 digits, or leave it blank.';
            }
          }
          break;
        case 'talk':
          if (!state.chat && !state.voice && !state.video) {
            errs.talk = 'Enable at least one way to talk.';
          }
          break;
        default:
          break;
      }
      return errs;
    },
    [form, isEdit, otp, verifiedEmail],
  );

  const isStepComplete = useCallback(
    (key: StepKey, state: FormState = form) => Object.keys(stepErrorsFor(key, state)).length === 0,
    [form, stepErrorsFor],
  );

  const centerActiveStep = useCallback(
    (index = safeStepIndex) => {
      const viewport = stepStripWidth.current || STEP_DOT_SLOT * STEP_WINDOW;
      const visibleIndex = token && !isEdit ? Math.max(0, index - firstProfileStep) : index;
      const x = Math.max(0, visibleIndex * STEP_DOT_SLOT + STEP_DOT_SLOT / 2 - viewport / 2);
      stepScrollRef.current?.scrollTo({ x, animated: true });
    },
    [firstProfileStep, isEdit, safeStepIndex, token],
  );

  useEffect(() => {
    const t = setTimeout(() => centerActiveStep(safeStepIndex), 50);
    return () => clearTimeout(t);
  }, [centerActiveStep, safeStepIndex, steps.length]);

  const renderStepDots = useCallback(() => {
    return (
      <ScrollView
        ref={stepScrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={STEP_DOT_SLOT}
        snapToAlignment="center"
        disableIntervalMomentum
        contentContainerStyle={styles.stepRow}
        style={styles.stepWindow}
        onLayout={(e) => {
          stepStripWidth.current = e.nativeEvent.layout.width;
          centerActiveStep(safeStepIndex);
        }}
      >
        {steps.map((s, i) => {
          if (token && !isEdit && (s.key === 'basics' || s.key === 'code')) return null;
          const complete = isStepComplete(s.key);
          const active = i === safeStepIndex;
          const reachable = isEdit || (i <= Math.max(safeStepIndex, maxReached) && (!!token || i < firstProfileStep));
          const filledGreen = complete;
          return (
            <Pressable
              key={s.key}
              onPress={() => {
                if (!reachable) return;
                const incomplete = i > safeStepIndex
                  ? steps.slice(safeStepIndex, i).findIndex((entry) => !isStepComplete(entry.key))
                  : -1;
                setStepIndex(incomplete < 0 ? i : safeStepIndex + incomplete);
              }}
              style={[
                styles.stepItem,
                active && styles.stepItemActive,
                !reachable && styles.stepItemLocked,
              ]}
              accessibilityState={{ selected: active, disabled: !reachable }}
              accessibilityLabel={s.label}
            >
              <View
                style={[
                  styles.stepDot,
                  active && styles.stepDotCenter,
                  filledGreen && styles.stepDotComplete,
                  active && !filledGreen && styles.stepDotActive,
                  active && filledGreen && styles.stepDotCompleteActive,
                ]}
              >
                <Text
                  style={[
                    styles.stepDotText,
                    (filledGreen || active) && styles.stepDotTextOn,
                  ]}
                >
                  {filledGreen ? '✓' : i + 1}
                </Text>
              </View>
              <Text
                style={[
                  styles.stepLabel,
                  active && styles.stepLabelActive,
                  filledGreen && styles.stepLabelComplete,
                ]}
                numberOfLines={2}
              >
                {s.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    );
  }, [
    centerActiveStep,
    firstProfileStep,
    isEdit,
    isStepComplete,
    maxReached,
    safeStepIndex,
    steps,
    token,
  ]);

  const leaveWizard = useCallback(() => {
    if (isEdit) {
      if (navigation.canGoBack()) {
        navigation.goBack();
        return;
      }
      const parent = navigation.getParent<NativeStackNavigationProp<AppStackParamList> | undefined>();
      if (parent) {
        parent.navigate('Tabs', { screen: 'Profile' });
        return;
      }
      return;
    }

    if (token) {
      if (safeStepIndex > firstProfileStep) setStepIndex(safeStepIndex - 1);
      return;
    }

    // Auth Register stack: normal back to Welcome/Login.
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }

  }, [firstProfileStep, isEdit, navigation, safeStepIndex, token]);

  useLayoutEffect(() => {
    const title = isEdit ? 'Edit profile' : 'Complete profile';
    navigation.setOptions({
      // One back control only — custom HeaderBackButton replaces the stack default.
      headerBackVisible: false,
      headerLeft: token && !isEdit && safeStepIndex <= firstProfileStep ? () => null : (props) => (
        <HeaderBackButton
          {...props}
          tintColor={colors.heading}
          displayMode="minimal"
          onPress={leaveWizard}
        />
      ),
      headerTitleAlign: 'left',
      headerTitle: title,
      headerTitleStyle: {
        color: colors.heading,
        fontSize: 17,
        fontWeight: '600',
      },
      headerRight: () => null,
      headerStyle: {
        backgroundColor: colors.bg,
      },
    });
  }, [firstProfileStep, isEdit, leaveWizard, navigation, safeStepIndex, token]);

  // Edit mode: unlock every step that already has valid data (green + tappable).
  useEffect(() => {
    if (!isEdit || boot) return;
    let highest = 0;
    steps.forEach((s, i) => {
      if (isStepComplete(s.key)) highest = Math.max(highest, i);
    });
    setMaxReached((m) => Math.max(m, highest, steps.length - 1));
  }, [isEdit, boot, steps, form, isStepComplete]);

  const validateStep = (): boolean => {
    setError('');
    const errs = stepErrorsFor(step);
    if (Object.keys(errs).length) {
      setErrors(errs);
      return false;
    }
    setFieldErrors({});
    return true;
  };

  const ensureVerified = useCallback(async () => {
    const email = form.email.trim().toLowerCase();
    const sessionMail = (user?.email || '').trim().toLowerCase();
    if (token && sessionMail && sessionMail === email) {
      setVerifiedEmail(true);
      return true;
    }
    if (otp.length !== 4) {
      setErrors({ otp: 'Enter the 4-digit email code.' });
      return false;
    }
    setLoading(true);
    setFieldErrors((errs) => {
      const next = { ...errs };
      delete next.otp;
      return next;
    });
    try {
      // Persist verified draft BEFORE setSession — verifying creates a token and
      // RootNavigator remounts this screen under RegisterFlow.
      const list = stepsFor(form.gender);
      const codeIdx = list.findIndex((s) => s.key === 'code');
      const advanceTo =
        codeIdx >= 0 && codeIdx + 1 < list.length
          ? codeIdx + 1
          : codeIdx >= 0
            ? 0
            : stepIndex;
      const res = await verifyOtp(email, otp);
      sessionHandoff.current = true;
      await writeRegistrationDraft({ form, stepIndex: Math.max(advanceTo, resumeAfterOtp.current ?? 0) });
      await setSession(res.token, res.user);
      setVerifiedEmail(true);
      return true;
    } catch (e) {
      sessionHandoff.current = false;
      setErrors({ otp: appErrorMessage(e, 'Code verification failed.') });
      return false;
    } finally {
      setLoading(false);
    }
  }, [form, otp, setSession, stepIndex, token, user?.email]);

  // Auto-verify as soon as all 4 digits are entered, then leave the Code step.
  useEffect(() => {
    if (boot || step !== 'code' || loading || sessionHandoff.current) return;

    if (
      token && (user?.email || '').trim().toLowerCase() === form.email.trim().toLowerCase()
    ) {
      setVerifiedEmail(true);
      advancePastCode();
      return;
    }

    if (otp.length !== 4) {
      otpAutoTried.current = '';
      return;
    }
    if (otpAutoTried.current === otp) return;
    otpAutoTried.current = otp;

    void (async () => {
      const ok = await ensureVerified();
      if (ok) {
        advancePastCode();
      }
    })();
  }, [
    advancePastCode,
    boot,
    ensureVerified,
    loading,
    otp,
    step,
    token,
    user?.email,
    verifiedEmail,
  ]);

  const sendOtp = async () => {
    setError('');
    setOtpHint('Sending code…');
    try {
      const res = await requestOtp(form.email.trim().toLowerCase(), 'register');
      setOtpHint(
        res.localCodeReady ? res.message : res.mailed
          ? 'Check your inbox for the verification code.'
          : 'Could not deliver the verification email. Tap Resend or contact support.',
      );
    } catch (cause) {
      setError(appErrorMessage(cause, 'Could not deliver the verification email.'));
      setOtpHint('');
    }
  };

  const goNext = async () => {
    Keyboard.dismiss();
    if (step === 'basics') {
      if (!validateStep()) return;
      // Already verified (e.g. remount after OTP) — skip Code → Gender.
      if (token && user?.email?.trim().toLowerCase() === form.email.trim().toLowerCase()) {
        const list = stepsFor(form.gender);
        const genderIdx = list.findIndex((s) => s.key === 'gender');
        const next = genderIdx >= 0 ? genderIdx : 1;
        setMaxReached((m) => Math.max(m, next));
        setStepIndex(next);
        return;
      }
      setMaxReached((m) => Math.max(m, 1));
      setStepIndex(1);
      void sendOtp();
      return;
    }
    if (step === 'code') {
      const ok = await ensureVerified();
      if (!ok) return;
      setMaxReached((m) => Math.max(m, safeStepIndex + 1));
      advancePastCode();
      return;
    }
    if (!validateStep()) return;
    if (safeStepIndex >= steps.length - 1) {
      await submit();
      return;
    }
    advanceStep();
  };

  const advanceStep = () => {
    const next = Math.min(safeStepIndex + 1, steps.length - 1);
    if (step === 'photos') {
      revealMaskAfterCrop.current = false;
      formScrollRef.current?.scrollTo({ y: 0, animated: false });
    }
    setMaxReached((m) => Math.max(m, next));
    setStepIndex(next);
  };

  const openPhotoAdjust = (src: string, replaceIndex: number | null, title = 'Frame your photo') => {
    setAdjustTitle(title);
    setAdjustReplaceIndex(replaceIndex);
    setAdjustSrc(src);
  };

  const closePhotoAdjust = () => {
    setAdjustSrc(null);
    setAdjustReplaceIndex(null);
    pendingPhotoQueue.current = [];
  };

  const onPhotoAdjusted = (dataUrl: string) => {
    const replaceAt = adjustReplaceIndex;
    setAdjustSrc(null);
    setAdjustReplaceIndex(null);

    if (!dataUrl.startsWith('data:image/')) {
      setError('Could not save the cropped photo. Please try another image.');
      pendingPhotoQueue.current = [];
      return;
    }

    const photos = [...form.photos];
    if (replaceAt !== null) photos[replaceAt] = dataUrl;
    else if (photos.length < MAX_PHOTOS) photos.push(dataUrl);

    const maskLayouts = padMaskLayouts(form.maskLayouts, photos.length);
    patch({ photos, photoChoice: 'add', maskLayouts, maskLayout: maskLayouts[0] });
    setError('');

    const nextQueued = pendingPhotoQueue.current.shift();
    if (nextQueued && photos.length < MAX_PHOTOS) {
      setTimeout(() => openPhotoAdjust(nextQueued, null, 'Frame next photo'), 160);
      return;
    }

    pendingPhotoQueue.current = [];
    revealMaskAfterCrop.current = true;
  };

  const pickPhotos = async (replaceIndex: number | null = null) => {
    let perm = await ImagePicker.getMediaLibraryPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) {
      perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    }
    if (!perm.granted) {
      setErrors({ photos: 'Photo library permission is required.' });
      return;
    }
    const freeSlots = replaceIndex != null ? 1 : Math.max(0, MAX_PHOTOS - form.photos.length);
    if (freeSlots < 1) return;

    const result = await ImagePicker.launchImageLibraryAsync({
      allowsMultipleSelection: replaceIndex == null,
      selectionLimit: freeSlots,
      quality: 1,
      mediaTypes: ['images'],
    });
    if (result.canceled) return;
    const uris = result.assets.map((a) => a.uri).filter(Boolean);
    if (!uris.length) return;

    if (replaceIndex != null) {
      openPhotoAdjust(uris[0], replaceIndex, 'Adjust this photo');
      return;
    }

    pendingPhotoQueue.current = uris.slice(1);
    openPhotoAdjust(uris[0], null, uris.length > 1 ? 'Frame first photo' : 'Frame your photo');
  };

  const submit = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setSubmissionFailed(false);
    setLoading(true);
    setError('');
    try {
      const bearer = token || await getToken();
      if (!bearer) {
        navigation.navigate('Login');
        return;
      }

      // Upload photos when member chose to add them (skip → server placeholder).
      const useCustomPhotos = form.photoChoice !== 'dummy' && form.photos.length > 0;
      let photoPaths = useCustomPhotos ? form.photos : [];
      let previewUrls = photoPaths;
      if (useCustomPhotos) {
        const cached = preparedPhotos.current;
        const prepared = cached?.source === form.photos && cached.bearer === bearer
          ? cached.result
          : await preparePhotosForSubmit(form.photos, bearer);
        if (prepared.paths.every((path) => !path.startsWith('data:image/'))) {
          preparedPhotos.current = { source: form.photos, bearer, result: prepared };
        }
        photoPaths = prepared.paths;
        previewUrls = prepared.previewUrls;
      }

      const payload: RegisterPayload = {
        phoneCode: form.phoneCode || '+91',
        phone: form.phone.replace(/\D/g, '') || '0000000000',
        dob: form.dob,
        gender: (isEdit && (user?.gender === 'Woman' || user?.gender === 'Man')
          ? user.gender
          : form.gender) as Gender,
        displayName: form.displayName.trim() || defaultDisplayName(form.email),
        country: form.country.trim() || 'India',
        state: form.state.trim(),
        district: form.district.trim(),
        city: form.district.trim(),
        languages: form.languages,
        education: form.education || 'Prefer not to say',
        occupation: form.occupation || 'Other',
        maritalStatus: form.maritalStatus || undefined,
        bio: form.bio.trim() || 'Hi! I just joined Ixoya.',
        interests: form.interests.filter(interest => !isRetiredInterest(interest)),
        ageMin: form.ageMin,
        ageMax: form.ageMax,
        distance: form.distance,
        prefLanguages: form.prefLanguages,
        prefEducation: form.prefEducation,
        prefMarital: form.prefMarital,
        chat:
          form.gender === 'Woman'
            ? form.chat || form.voice || form.video
              ? form.chat
              : true
            : true,
        voice: form.gender === 'Woman' ? form.voice : false,
        video: form.gender === 'Woman' ? form.video : false,
        videoStyle: form.gender === 'Woman' ? (form.video ? 'open' : null) : null,
        photos: photoPaths,
        usePlaceholderPhotos: form.photoChoice === 'dummy' || (!form.photos.length && (user?.photos || []).some((photo) => !isDefaultProfilePhoto(photo))),
        termsAccepted: true,
        earningJoined: form.gender === 'Woman' && (!!form.earningJoined || form.bankTiming === 'now'),
        ...(form.gender === 'Woman' && form.bankTiming === 'now' ? {
          legalName: form.legalName.trim(),
          bankName: form.bankName.trim(),
          accountNumber: form.accountNumber.trim(),
          ifsc: form.ifsc.trim(),
          bankPhone: form.bankPhone.trim() || null,
        } : {}),
        maskOn: useCustomPhotos && form.maskOn,
        maskLayout:
          useCustomPhotos && form.maskOn
            ? form.maskLayouts[0] || form.maskLayout
            : null,
        maskLayouts:
          useCustomPhotos && form.maskOn
            ? padMaskLayouts(form.maskLayouts, Math.max(form.photos.length, 1)).slice(
                0,
                Math.max(form.photos.length, 1),
              )
            : null,
        talkPlan: null,
      };
      const res = await completeRegistration(payload, bearer);
      if (!isEdit) {
        sessionHandoff.current = true;
        await clearRegistrationDraft();
      }
      setGenderLocked(true);

      // Prefer server URLs; if the response is empty, keep freshly uploaded previews so UI is not blank.
      const serverPhotos = Array.isArray(res.user?.photos) ? res.user.photos.filter(Boolean) : [];
      const nextUser = {
        ...res.user,
        photos: serverPhotos.length > 0 ? serverPhotos : previewUrls,
        maskOn: form.maskOn,
        maskLayout: form.maskOn ? form.maskLayouts[0] || form.maskLayout : null,
        maskLayouts: form.maskOn ? form.maskLayouts : null,
      };
      setUser(nextUser);
      if (isEdit && navigation.canGoBack()) navigation.goBack();
      else {
        setDone(true);
        setNotifPromptVisible(true);
      }
    } catch (e) {
      if (!isUnauthorized(e) && !reportAppFailure(e)) {
        setSubmissionFailed(true);
        const details = isApiError(e) && e.status === 422
          ? Object.values(e.errors ?? {}).flat().find((message) => typeof message === 'string' && message.length <= 180)
          : undefined;
        if (details) {
          setError(`${details} Update that field and retry submission.`);
        } else if (isApiError(e) && e.status === 422 && /photo/i.test(e.message)) {
          setError('One of your photos could not be saved. Choose another photo or skip photos, then retry submission.');
        } else {
          setError('Could not save your profile right now. Tap Retry submission.');
        }
      }
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  if (token && !user) {
    return (
      <View style={[shared.screenPad, shared.center]}>
        <Surface style={{ gap: spacing.md, width: '100%', maxWidth: 420 }}>
          <Text style={shared.heading}>Restore your session</Text>
          <Button title="Try again" block onPress={() => void refresh()} />
        </Surface>
      </View>
    );
  }

  if (boot || metaLoading) return <Loading full label={isEdit ? 'Loading profile…' : 'Loading registration…'} />;

  if (!meta) {
    return (
      <View style={[shared.screenPad, shared.center]}>
        <Surface style={{ gap: spacing.md, width: '100%', maxWidth: 420 }}>
          <Text style={shared.heading}>{isEdit ? 'Couldn’t open Edit Profile' : 'Couldn’t open Create account'}</Text>
          {metaError ? <Text style={shared.muted}>{metaError}</Text> : null}
          <Button title="Try again" block onPress={() => {
            setMetaLoading(true);
            setMetaError('');
            setMetaAttempt(attempt => attempt + 1);
          }} />
          <Button
            title="Back"
            variant="ghost"
            block
            onPress={() => {
              if (navigation.canGoBack()) navigation.goBack();
              else navigation.navigate('Welcome');
            }}
          />
        </Surface>
      </View>
    );
  }

  if (done) {
    return (
      <View style={[shared.screenPad, shared.center]}>
        <Surface style={styles.success}>
          <Text style={styles.check}>✓</Text>
          <Text style={shared.heading}>{isEdit ? 'Profile updated' : 'Profile complete'}</Text>
          <Text style={shared.muted}>
            {isEdit
              ? 'Your changes are saved. Returning to Profile…'
              : 'Welcome to Ixoya. Your profile is ready.'}
          </Text>
          {isEdit ? (
            <Button
              title="Back to Profile"
              onPress={() => {
                if (navigation.canGoBack()) navigation.goBack();
              }}
              style={{ marginTop: spacing.lg }}
            />
          ) : null}
        </Surface>
        <Modal
          visible={notifPromptVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setNotifPromptVisible(false)}
        >
          <View style={styles.locationOverlay}>
            <View style={styles.locationCard}>
              <Text style={styles.locationTitle}>Stay in the loop</Text>
              <Text style={styles.locationCopy}>
                Turn on notifications so you never miss incoming calls and messages on Ixoya.
              </Text>
              <Button
                title="Enable notifications"
                block
                onPress={() => {
                  void (async () => {
                    try {
                      const { getExpoPushToken, registerPushTokenWithServer } = await import(
                        '../notifications/push'
                      );
                      const pushToken = await getExpoPushToken();
                      const session = token || (await getToken());
                      if (pushToken && session) registerPushTokenWithServer(session);
                    } catch {
                      /* optional */
                    } finally {
                      setNotifPromptVisible(false);
                    }
                  })();
                }}
              />
              <Pressable
                style={styles.locationSecondary}
                onPress={() => setNotifPromptVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Not now"
              >
                <Text style={styles.locationSecondaryText}>Not now</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      </View>
    );
  }

  const phoneCodes = meta.phoneCodes || [];
  const phoneLabel =
    phoneCodes.find((c) => c.code === form.phoneCode)?.label || form.phoneCode;
  const womanRates = meta.womanRates || {
    chat: 1,
    voice: 10,
    videoMask: 20,
    videoOpen: 30,
    currency: 'INR',
    unit: 'min',
  };

  return (
    <KeyboardAvoidingView
      style={shared.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? (isEdit ? 110 : 72) : 0}
    >
      <View style={styles.stepBar}>{renderStepDots()}</View>
      <KeyboardScrollView
        scrollRef={formScrollRef}
        automaticallyAdjustKeyboardInsets={false}
        style={styles.formScroll}
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(spacing.xl, insets.bottom + spacing.md) },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
      >
        <Surface>
          {step === 'basics' && (
            <View style={shared.gapMd}>
              <Text style={shared.eyebrow}>Get Started</Text>
              <Text style={shared.heading}>Enter your email</Text>
              <Text style={shared.help}>You will receive an OTP on this email.</Text>
              <Field label="Email address" error={fieldErrors.email}>
                <TextInput
                  style={[shared.input, fieldErrors.email && shared.inputError]}
                  autoCapitalize="none"
                  keyboardType="email-address"
                 
                  value={form.email}
                  onChangeText={(email) => {
                    patch({ email });
                    setVerifiedEmail(false);
                    setOtp('');
                  }}
                  placeholder="name@example.com"
                  placeholderTextColor={colors.softText}
                />
              </Field>
              <View style={styles.agreeRow}>
                <Pressable
                  onPress={() => patch({ termsAccepted: !form.termsAccepted })}
                  hitSlop={8}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: form.termsAccepted }}
                >
                  <View
                    style={[
                      styles.agreeBox,
                      form.termsAccepted && styles.agreeBoxOn,
                      fieldErrors.termsAccepted ? styles.agreeBoxError : null,
                    ]}
                  >
                    {form.termsAccepted ? <Text style={styles.agreeMark}>✓</Text> : null}
                  </View>
                </Pressable>
                <Text style={styles.agreeText}>
                  I agree to the{' '}
                  {EMAIL_AGREEMENTS.map((item, i) => (
                    <Text key={item.key}>
                      {i === 0 ? '' : i === EMAIL_AGREEMENTS.length - 1 ? ', and ' : ', '}
                      <Text style={styles.agreeLink} onPress={() => setLegalKey(item.key)}>
                        {item.label}
                      </Text>
                    </Text>
                  ))}
                  . I am registering for marriage or friendship.
                </Text>
              </View>
              {fieldErrors.termsAccepted ? (
                <Text style={shared.fieldError}>{fieldErrors.termsAccepted}</Text>
              ) : null}
            </View>
          )}

          {step === 'gender' && (
            <View style={shared.gapMd}>
              <Text style={shared.heading}>Select Your Gender</Text>
              <View style={styles.genderGrid}>
                {(
                  [
                    { key: 'Man' as Gender, title: 'Male', symbol: '♂' },
                    { key: 'Woman' as Gender, title: 'Female', symbol: '♀' },
                  ] as const
                ).map((g) => {
                  const on = form.gender === g.key;
                  return (
                    <Pressable
                      key={g.key}
                      disabled={genderLocked}
                      style={[
                        styles.genderCard,
                        on && styles.genderCardOn,
                        genderLocked && !on && { opacity: 0.45 },
                      ]}
                      onPress={() => {
                        if (genderLocked) return;
                        patch({ gender: g.key });
                        setFieldErrors({});
                      }}
                    >
                      <View style={[styles.genderOrb, on && styles.genderOrbOn]}>
                        <Text style={[styles.genderSymbol, on && styles.genderSymbolOn]}>
                          {g.symbol}
                        </Text>
                      </View>
                      <Text style={[styles.genderTitle, on && styles.genderTitleOn]}>{g.title}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {genderLocked ? (
                <Text style={styles.genderNote}>Gender is locked and can't be changed</Text>
              ) : null}
              {fieldErrors.gender ? <Text style={shared.fieldError}>{fieldErrors.gender}</Text> : null}
            </View>
          )}

          {step === 'language' && (
            <View style={shared.gapMd}>
              <Text style={shared.heading}>Choose your languages</Text>
              <Text style={shared.help}>Select one or more languages you are comfortable with</Text>
              {LANGUAGE_CARDS.map((lang) => {
                const on = form.languages.includes(lang.name);
                return (
                  <Pressable
                    key={lang.name}
                    style={[styles.langCard, on && styles.langCardOn]}
                    onPress={() =>
                      patch({
                        languages: on
                          ? form.languages.filter((x) => x !== lang.name)
                          : [...form.languages, lang.name],
                      })
                    }
                  >
                    <View style={styles.langGlyph}>
                      <Text style={styles.langGlyphText}>{lang.glyph}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.langName}>{lang.name}</Text>
                      <Text style={styles.langNative}>{lang.native}</Text>
                    </View>
                    {on ? (
                      <View style={styles.langCheck}>
                        <Text style={styles.langCheckMark}>✓</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
              {fieldErrors.languages ? (
                <Text style={shared.fieldError}>{fieldErrors.languages}</Text>
              ) : null}
            </View>
          )}

          {step === 'code' && (
            <View style={shared.gapMd}>
              <Text style={shared.eyebrow}>Email</Text>
              <Text style={shared.heading}>Enter the email code</Text>
              <Text style={shared.muted}>
                We sent a code to <Text style={styles.strong}>{form.email}</Text>.
              </Text>
              {otpHint ? <Text style={shared.help}>{otpHint}</Text> : null}
              <OtpInput value={otp} onChange={setOtp} length={4} />
              {fieldErrors.otp ? <Text style={shared.fieldError}>{fieldErrors.otp}</Text> : null}
              {loading ? (
                <Text style={{ color: colors.plumMid, fontWeight: '700' }}>Verifying…</Text>
              ) : verifiedEmail ? (
                <Text style={{ color: colors.success, fontWeight: '700' }}>Email verified ✓</Text>
              ) : (
                <Text style={shared.help}>Enters automatically when all 4 digits are filled.</Text>
              )}
              <Pressable
                onPress={() => {
                  otpAutoTried.current = '';
                  void sendOtp();
                }}
                disabled={loading}
              >
                <Text style={styles.resend}>Resend code</Text>
              </Pressable>
            </View>
          )}

          {step === 'earn' && (() => {
            const bankStatus = String(
              (user as { bankVerificationStatus?: string } | null | undefined)?.bankVerificationStatus || '',
            ).toLowerCase();
            const bankRemarks =
              (user as { bankVerificationRemarks?: string | null } | null | undefined)?.bankVerificationRemarks ||
              null;
            const statusMeta =
              bankStatus === 'verified'
                ? { label: 'Verified', tone: '#7ddeb0', icon: 'checkmark-circle' as const, border: 'rgba(125,222,176,0.45)', bg: 'rgba(22,53,40,0.85)' }
                : bankStatus === 'pending'
                  ? { label: 'Pending Verification', tone: '#ffd27a', icon: 'time-outline' as const, border: 'rgba(255,210,122,0.55)', bg: 'rgba(58,40,18,0.9)' }
                  : bankStatus === 'invalid'
                    ? { label: 'Invalid Bank Details', tone: '#ffb3c0', icon: 'alert-circle-outline' as const, border: 'rgba(255,179,192,0.5)', bg: 'rgba(74,28,40,0.9)' }
                    : { label: 'Unverified', tone: colors.muted, icon: 'ellipse-outline' as const, border: colors.border, bg: colors.plumSoft };
            const statusNote =
              bankRemarks ||
              (bankStatus === 'pending'
                ? 'Queued for bank review'
                : bankStatus === 'verified'
                  ? 'Bank details verified'
                  : bankStatus === 'invalid'
                    ? 'Update bank details and resubmit'
                    : 'Changing bank details resets verification until admin review');
            const bankOptions = form.bankName.trim() && !BANK_OPTIONS.includes(form.bankName.trim())
              ? [form.bankName.trim(), ...BANK_OPTIONS]
              : BANK_OPTIONS;

            return (
              <View style={shared.gapMd}>
                <Text style={shared.eyebrow}>Payout</Text>
                <Text style={[shared.heading, styles.payoutHeading]}>Payment &amp; Bank Details</Text>

                {isEdit && user?.accountNumber ? (
                  <View style={[styles.bankStatusPill, { borderColor: statusMeta.border, backgroundColor: statusMeta.bg }]}>
                    <Ionicons name={statusMeta.icon} size={15} color={statusMeta.tone} />
                    <Text style={[styles.bankStatusLabel, { color: statusMeta.tone }]}>{statusMeta.label}</Text>
                    <View style={styles.bankStatusDivider} />
                    <Text style={styles.bankStatusRemarks} numberOfLines={2}>{statusNote}</Text>
                  </View>
                ) : null}

                <Choice
                  icon="business-outline"
                  label={user?.accountNumber ? 'Edit Bank Account' : 'Add Bank Account'}
                  sub={
                    user?.accountNumber
                      ? 'Update bank details to request withdrawals.'
                      : 'Bank details are needed to request withdrawals.'
                  }
                  selected={form.bankTiming !== 'later'}
                  onPress={() => patch(isEdit ? { bankTiming: 'now' } : { earningJoined: true, bankTiming: 'now' })}
                />
                <Choice
                  icon="calendar-outline"
                  label="Add Later"
                  sub="Continue without changing bank details."
                  selected={form.bankTiming === 'later'}
                  onPress={() => patch({
                    bankTiming: 'later',
                    earningJoined: isEdit ? user?.earningJoined ?? false : true,
                  })}
                />
                {fieldErrors.earningJoined ? (
                  <Text style={shared.fieldError}>{fieldErrors.earningJoined}</Text>
                ) : null}

                {form.bankTiming !== 'later' ? (
                  <View style={styles.bankForm}>
                    <Field label="Account Holder Name" required error={fieldErrors.legalName}>
                      <View style={[styles.iconInput, fieldErrors.legalName && shared.inputError]}>
                        <Ionicons name="person-outline" size={18} color={colors.muted} />
                        <TextInput
                          style={styles.iconInputField}
                          value={form.legalName}
                          onChangeText={(legalName) => patch({ bankTiming: 'now', legalName })}
                          placeholderTextColor={colors.softText}
                          returnKeyType="next"
                          blurOnSubmit={false}
                        />
                      </View>
                    </Field>

                    <Dropdown
                      label="Bank Name"
                      required
                      icon="business-outline"
                      placeholder="Select bank"
                      value={form.bankName}
                      options={bankOptions}
                      onChange={(bankName) => patch({ bankTiming: 'now', bankName })}
                      error={fieldErrors.bankName}
                    />

                    <Field label="Account Number" required error={fieldErrors.accountNumber}>
                      <View style={[styles.iconInput, fieldErrors.accountNumber && shared.inputError]}>
                        <Ionicons name="card-outline" size={18} color={colors.muted} />
                        <TextInput
                          style={styles.iconInputField}
                          keyboardType="number-pad"
                          value={form.accountNumber}
                          onChangeText={(accountNumber) =>
                            patch({ bankTiming: 'now', accountNumber: accountNumber.replace(/\s+/g, '') })
                          }
                          placeholderTextColor={colors.softText}
                          returnKeyType="next"
                          blurOnSubmit={false}
                        />
                      </View>
                    </Field>

                    <Field label="IFSC Code" required error={fieldErrors.ifsc}>
                      <View style={[styles.iconInput, fieldErrors.ifsc && shared.inputError]}>
                        <Ionicons name="pricetag-outline" size={18} color={colors.muted} />
                        <TextInput
                          style={styles.iconInputField}
                          autoCapitalize="characters"
                          autoCorrect={false}
                          value={form.ifsc}
                          onChangeText={(ifsc) =>
                            patch({ bankTiming: 'now', ifsc: ifsc.replace(/\s+/g, '').toUpperCase() })
                          }
                          placeholderTextColor={colors.softText}
                          returnKeyType="done"
                        />
                      </View>
                    </Field>
                  </View>
                ) : null}
              </View>
            );
          })()}

          {step === 'profile' && (
            <View style={styles.aboutRoot}>
              <Text style={styles.aboutTitle}>About you</Text>

              <View style={styles.aboutBlock}>
                <Field label="Name" error={fieldErrors.displayName}>
                  <TextInput
                    style={shared.input}
                    maxLength={24}
                    placeholder="Your name"
                    autoCapitalize="words"
                   
                    value={form.displayName}
                    onChangeText={(displayName) => patch({ displayName })}
                  />
                </Field>
                <DobPicker
                  value={form.dob}
                  onChange={(dob) => patch({ dob })}
                  error={fieldErrors.dob}
                />
              </View>

              <View style={styles.aboutBlock}>
                <Dropdown
                  label="Profession"
                  placeholder="Select profession"
                  value={form.occupation}
                  options={meta.occupation}
                  onChange={(occupation) => patch({ occupation })}
                  error={fieldErrors.occupation}
                />
                <Dropdown
                  label="Marital status"
                  placeholder="Select status"
                  value={form.maritalStatus}
                  options={meta.maritalStatus}
                  onChange={(maritalStatus) => patch({ maritalStatus })}
                  error={fieldErrors.maritalStatus}
                />
              </View>

              <View style={styles.aboutInterests}>
                <Text style={styles.aboutInterestsLabel}>Interests</Text>
                <View style={styles.interestWrap}>
                  {Array.from(new Set([...meta.interests, ...form.interests])).filter(interest => !isRetiredInterest(interest)).map((item) => {
                    const on = form.interests.includes(item);
                    return (
                      <Pressable
                        key={item}
                        style={[styles.interestChip, on && styles.interestChipOn]}
                        onPress={() =>
                          patch({
                            interests: on
                              ? form.interests.filter((x) => x !== item)
                              : [...form.interests, item],
                          })
                        }
                      >
                        <Text style={[styles.interestChipText, on && styles.interestChipTextOn]}>
                          {meta.interestLabels?.[item] ?? item}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                {fieldErrors.interests ? (
                  <Text style={shared.fieldError}>{fieldErrors.interests}</Text>
                ) : null}
              </View>
            </View>
          )}

          {step === 'preferences' && (
            <View style={shared.gapMd}>
              <Text style={shared.eyebrow}>Preferences</Text>
              <Text style={shared.heading}>Who you would like to meet</Text>
              <DualAgeStepper
                label="Preferred age range"
                minValue={form.ageMin}
                maxValue={form.ageMax}
                min={18}
                max={70}
                onChangeMin={(ageMin) => patch({ ageMin })}
                onChangeMax={(ageMax) => patch({ ageMax })}
                error={fieldErrors.ageMin}
              />
              <RangeStepper
                label="Preferred distance"
                value={form.distance}
                min={2}
                max={500}
                step={1}
                suffix=" km"
                onChange={(distance) => patch({ distance })}
              />
              <Text style={shared.help}>
                Distance is a preference only. Profiles still show a district, not a street.
              </Text>
              <MultiSelectDropdown
                label="Meet by language"
                values={form.prefLanguages}
                options={meta.meetLanguages}
                onChange={(prefLanguages) => patch({ prefLanguages })}
              />
              <Dropdown
                label="Meet by education"
                value={form.prefEducation}
                options={['Any', ...meta.education]}
                onChange={(prefEducation) => patch({ prefEducation })}
              />
              <Dropdown
                label="Meet by marital status"
                value={form.prefMarital}
                options={['Any', ...meta.maritalStatus]}
                onChange={(prefMarital) => patch({ prefMarital })}
              />
            </View>
          )}

          {step === 'talk' && (
            <View style={shared.gapMd}>
              <Text style={shared.eyebrow}>Talk</Text>
              <Text style={shared.heading}>Ways members can contact you</Text>
              <Text style={shared.help}>
                Turn on message, audio, and video. Video defaults to without mask.
              </Text>
              <Choice
                label="Message"
                sub={`Earn up to ₹${womanRates.chat}/message`}
                selected={form.chat}
                onPress={() => patch({ chat: !form.chat })}
              />
              <Choice
                label="Audio call"
                sub={`Earn up to ₹${womanRates.voice}/min`}
                selected={form.voice}
                onPress={() => patch({ voice: !form.voice })}
              />
              <Choice
                label="Video call"
                sub={`Earn up to ₹${womanRates.videoOpen}/min`}
                selected={form.video}
                onPress={() =>
                  patch({
                    video: !form.video,
                    videoStyle: !form.video ? 'open' : '',
                    maskOn: false,
                  })
                }
              />
              {fieldErrors.talk ? <Text style={shared.fieldError}>{fieldErrors.talk}</Text> : null}
            </View>
          )}

          {step === 'photos' && (
            <View style={shared.gapMd}>
              <Text style={shared.eyebrow}>Photos</Text>
              <Text style={shared.heading}>Profile photos</Text>
              <Choice
                label="Add your photos"
                selected={form.photoChoice === 'add'}
                onPress={() => {
                  patch({ photoChoice: 'add' });
                  void pickPhotos(form.photos.length >= MAX_PHOTOS ? 0 : null);
                }}
              />
              <Choice
                label="Use dummy photo"
                sub="Continue with a default photo for your selected gender."
                selected={form.photoChoice === 'dummy'}
                onPress={() => {
                  patch({ photoChoice: 'dummy' });
                  setError('');
                  advanceStep();
                }}
              />
              {fieldErrors.photoChoice ? <Text style={shared.fieldError}>{fieldErrors.photoChoice}</Text> : null}
              {fieldErrors.photos ? <Text style={shared.fieldError}>{fieldErrors.photos}</Text> : null}
              {form.photoChoice === 'add' && form.photos.length > 0 ? (
                <>
                  <Text style={shared.help}>Tap a photo to crop it. Your first photo appears on your profile.</Text>
                  <View style={styles.photoGrid}>
                    {Array.from({ length: MAX_PHOTOS }, (_, index) => {
                      const uri = form.photos[index];
                      return (
                        <View key={index} style={styles.photoColumn}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={uri ? `Crop photo ${index + 1}` : `Add photo ${index + 1}`}
                            style={styles.photoSlot}
                            onPress={() => {
                              if (uri) openPhotoAdjust(uri, index, 'Crop photo');
                              else void pickPhotos();
                            }}
                          >
                            {uri ? (
                              <View style={styles.photoFrame}>
                                <Image source={{ uri }} style={{ width: '100%', height: '100%' }} />
                                {form.maskOn ? (
                                  <FaceMaskOverlay photoUri={uri} hideBadge layout={form.maskLayouts[index] || form.maskLayout} />
                                ) : null}
                                <View style={styles.photoEditBadge}>
                                  <Text style={styles.photoEditBadgeText}>{index === 0 ? 'Main photo' : 'Photo 2'}</Text>
                                </View>
                              </View>
                            ) : (
                              <View style={styles.addPhotoWrap}>
                                <Text style={styles.addPhoto}>+</Text>
                                <Text style={styles.addPhotoHint}>{index === 0 ? 'Add main photo' : 'Add another photo'}</Text>
                              </View>
                            )}
                          </Pressable>
                          {uri ? (
                            <View style={shared.rowBetween}>
                              <Pressable accessibilityRole="button" accessibilityLabel={`Replace photo ${index + 1}`} hitSlop={6} onPress={() => void pickPhotos(index)}>
                                <Text style={[shared.label, styles.mt]}>Replace</Text>
                              </Pressable>
                              <Pressable accessibilityRole="button" accessibilityLabel={`Remove photo ${index + 1}`} hitSlop={6} onPress={() => {
                                const photos = form.photos.filter((_, item) => item !== index);
                                const maskLayouts = padMaskLayouts(form.maskLayouts.filter((_, item) => item !== index), photos.length);
                                patch({ photos, maskLayouts, maskLayout: maskLayouts[0] });
                              }}>
                                <Text style={[shared.label, styles.mt]}>Remove</Text>
                              </Pressable>
                            </View>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>

                  {form.photos.length > 0 ? (
                    <View ref={maskSectionRef} collapsable={false} onLayout={revealMaskSection} style={shared.gapMd}>
                      <PublicMaskPreview
                        photoUri={form.photos[0]}
                        maskOn={form.maskOn}
                        layout={form.maskLayouts[0] || form.maskLayout}
                        title="Public photos"
                        kicker="Privacy"
                        showModeToggle
                        toggleOnly
                        onMaskOnChange={(on) => patch({ maskOn: on })}
                        onLayoutChange={() => undefined}
                      />
                      <View style={styles.maskRow}>
                        {form.photos.map((uri, photoIndex) => (
                          <PublicMaskPreview
                            key={`mask-photo-${photoIndex}-${uri.slice(0, 24)}`}
                            photoUri={uri}
                            maskOn={form.maskOn}
                            compact
                            showModeToggle={false}
                            kicker={`Photo ${photoIndex + 1}`}
                            title={form.maskOn ? 'Face mask' : 'Clear view'}
                            layout={
                              form.maskLayouts[photoIndex] || {
                                ...defaultMaskLayout,
                              }
                            }
                            onMaskOnChange={() => undefined}
                            onLayoutChange={(layout) => {
                              const maskLayouts = padMaskLayouts(
                                form.maskLayouts,
                                form.photos.length,
                              );
                              maskLayouts[photoIndex] = layout;
                              patch({
                                maskLayouts,
                                ...(photoIndex === 0 ? { maskLayout: layout } : null),
                              });
                            }}
                          />
                        ))}
                      </View>
                    </View>
                  ) : null}
                </>
              ) : null}
            </View>
          )}

          {step === 'review' && (
            <View style={shared.gapMd}>
              <Text style={shared.eyebrow}>Review</Text>
              <Text style={shared.heading}>Confirm your profile</Text>
              <Text style={shared.muted}>
                {form.displayName} · {form.gender} · {form.country}
                {form.state ? ` / ${form.state}` : ''}
                {form.district ? ` / ${form.district}` : ''}
              </Text>
              <View
                style={[styles.termsPanel, fieldErrors.termsAccepted ? styles.termsAcceptError : null]}
              >
                <Text style={styles.termsKicker}>Agreement</Text>
                <View style={styles.termsAcceptInner}>
                  <Pressable
                    onPress={() => patch({ termsAccepted: !form.termsAccepted })}
                    hitSlop={8}
                  >
                    <View style={[styles.checkbox, form.termsAccepted && styles.checkboxOn]}>
                      {form.termsAccepted ? <Text style={styles.checkboxMark}>✓</Text> : null}
                    </View>
                  </Pressable>
                  <Text style={styles.termsText}>
                    I agree to the{' '}
                    <Text style={styles.termsInlineLink} onPress={() => setLegalKey('terms')}>
                      Terms
                    </Text>
                    ,{' '}
                    <Text style={styles.termsInlineLink} onPress={() => setLegalKey('privacy')}>
                      Privacy
                    </Text>
                    ,{' '}
                    <Text style={styles.termsInlineLink} onPress={() => setLegalKey('payment')}>
                      Payment
                    </Text>
                    ,{' '}
                    <Text style={styles.termsInlineLink} onPress={() => setLegalKey('refund')}>
                      Refunds
                    </Text>
                    ,{' '}
                    <Text style={styles.termsInlineLink} onPress={() => setLegalKey('guidelines')}>
                      Guidelines
                    </Text>
                    , and{' '}
                    <Text style={styles.termsInlineLink} onPress={() => setLegalKey('safety')}>
                      Safety
                    </Text>
                    . I am registering for marriage or friendship.
                  </Text>
                </View>
              </View>
              {fieldErrors.termsAccepted ? (
                <Text style={shared.fieldError}>{fieldErrors.termsAccepted}</Text>
              ) : null}
            </View>
          )}

          {error && !Object.keys(fieldErrors).length ? (
            <Text accessibilityLiveRegion="polite" style={[shared.fieldError, styles.mt]}>{error}</Text>
          ) : null}

          {(step === 'photos' && (form.photoChoice !== 'add' || form.photos.length === 0)) ||
            (step === 'code' && !verifiedEmail) ? null : (
            <Button
              title={
                submissionFailed && safeStepIndex >= steps.length - 1
                  ? 'Retry submission'
                  : isEdit
                    ? 'Save Changes'
                    : step === 'basics'
                      ? token
                        ? 'Continue'
                        : 'Send OTP'
                      : step === 'talk'
                        ? 'Continue'
                        : safeStepIndex >= steps.length - 1
                          ? 'Save and continue'
                          : 'Continue'
              }
              onPress={goNext}
              loading={loading}
              block
              leftIcon={
                isEdit && !loading ? (
                  <Ionicons name="checkmark" size={18} color="#2a0a14" />
                ) : undefined
              }
              style={styles.primaryAction}
            />
          )}

          {!keyboardVisible && (isEdit || !token) ? (
            isEdit ? (
              <View style={styles.loginFooter}>
                <Pressable
                  onPress={() => {
                    if (navigation.canGoBack()) navigation.goBack();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel edit"
                >
                  <Text style={styles.loginLink}>Cancel</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.loginFooter}>
                <Text style={styles.loginMuted}>Already registered?</Text>
                <Pressable
                  onPress={() => {
                    void (async () => {
                      try {
                        await clearRegistrationDraft();
                      } catch {
                        /* ignore */
                      }
                      requestOpenLogin();
                      try {
                        if (token) await logout();
                      } catch {
                        /* logout clears local session even if API is already unauthenticated */
                      }
                      navigation.navigate('Login');
                    })();
                  }}
                  accessibilityRole="link"
                  accessibilityLabel="Log in"
                >
                  <Text style={styles.loginLink}>Log in</Text>
                </Pressable>
              </View>
            )
          ) : null}

        </Surface>
      </KeyboardScrollView>

      {adjustSrc ? (
        <PhotoAdjustModal
          src={adjustSrc}
          title={adjustTitle}
          onCancel={closePhotoAdjust}
          onConfirm={onPhotoAdjusted}
        />
      ) : null}

      <Modal
        visible={legalKey !== null}
        animationType="slide"
        onRequestClose={() => setLegalKey(null)}
      >
        <View style={[styles.legalScreen, { paddingTop: insets.top + 8 }]}>
          <View style={styles.legalBar}>
            <Text style={styles.legalTitle} numberOfLines={1}>
              {legalKey ? LEGAL_DOCS[legalKey].title : ''}
            </Text>
            <Pressable onPress={() => setLegalKey(null)} hitSlop={8}>
              <Text style={styles.legalClose}>Close</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.legalBody}>
            {legalKey
              ? LEGAL_DOCS[legalKey].paragraphs.map((p) => (
                  <Text key={p.slice(0, 32)} style={styles.legalPara}>
                    {p}
                  </Text>
                ))
              : null}
          </ScrollView>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function Field({
  label,
  required,
  error,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={shared.label}>
        {label}
        {required ? <Text style={styles.requiredMark}> *</Text> : null}
      </Text>
      {children}
      {error ? <Text style={shared.fieldError}>{error}</Text> : null}
    </View>
  );
}

function Choice({
  label,
  sub,
  icon,
  selected,
  onPress,
}: {
  label: string;
  sub?: string;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[styles.choice, selected && styles.choiceOn]}
    >
      <View style={[styles.radio, selected && styles.radioOn]}>
        {selected ? <View style={styles.radioDot} /> : null}
      </View>
      {icon ? (
        <View style={[styles.choiceIconWrap, selected && styles.choiceIconWrapOn]}>
          <Ionicons name={icon} size={18} color={selected ? colors.accentBright : colors.muted} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={styles.choiceLabel}>{label}</Text>
        {sub ? <Text style={styles.choiceSub}>{sub}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  top: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
    backgroundColor: colors.bg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    zIndex: 20,
    elevation: 8,
  },
  stepBar: {
    paddingHorizontal: spacing.sm,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: colors.bg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  stepWindow: {
    width: '100%',
    maxWidth: STEP_DOT_SLOT * STEP_WINDOW,
    alignSelf: 'center',
  },
  stepRow: {
    alignItems: 'flex-start',
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  stepItem: {
    width: STEP_DOT_SLOT,
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 5,
    paddingHorizontal: 4,
  },
  stepItemActive: {
    opacity: 1,
  },
  stepDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotCenter: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.accentText,
  },
  stepItemLocked: {
    opacity: 0.4,
  },
  stepDotActive: {
    backgroundColor: colors.plumMid,
    borderColor: 'transparent',
  },
  stepDotComplete: {
    backgroundColor: colors.success,
    borderColor: 'transparent',
  },
  stepDotCompleteActive: {
    backgroundColor: colors.success,
    borderColor: colors.heading,
    borderWidth: 2,
  },
  stepDotText: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '800',
  },
  stepDotTextOn: {
    color: '#0f2418',
  },
  stepLabel: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
    width: '100%',
    lineHeight: 13,
  },
  stepLabelActive: {
    color: colors.heading,
    fontWeight: '600',
  },
  stepLabelComplete: {
    color: colors.success,
    fontWeight: '600',
  },
  scroll: { padding: spacing.lg },
  formScroll: { flex: 1 },
  phoneRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  codeCol: { width: 128 },
  phoneCol: { flex: 1, gap: 4 },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 14,
    minWidth: '46%',
    flexGrow: 1,
  },
  choiceOn: {
    borderColor: colors.accentBright,
    backgroundColor: 'rgba(74, 36, 50, 0.95)',
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: {
    borderColor: colors.accentBright,
    backgroundColor: 'transparent',
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.accentBright,
  },
  choiceIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  choiceIconWrapOn: {
    backgroundColor: 'rgba(255, 109, 134, 0.16)',
  },
  choiceLabel: { color: colors.heading, fontWeight: '600', fontSize: 14 },
  choiceSub: { color: colors.muted, fontSize: 12, marginTop: 3, lineHeight: 16 },
  strong: { color: colors.heading, fontWeight: '700' },
  resend: {
    color: colors.plumMid,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  payoutHeading: {
    marginBottom: 4,
  },
  bankStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  bankStatusLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 0,
  },
  bankStatusDivider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
    minHeight: 14,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  bankStatusRemarks: {
    flex: 1,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 15,
  },
  bankForm: {
    gap: 14,
    marginTop: 2,
  },
  iconInput: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.elev,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    minHeight: 50,
  },
  iconInputField: {
    flex: 1,
    color: colors.text,
    fontSize: 16,
    paddingVertical: 12,
    borderWidth: 0,
    backgroundColor: 'transparent',
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  requiredMark: {
    color: colors.accentBright,
    fontWeight: '800',
  },
  videoBox: {
    marginTop: 4,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.plumSoft,
    gap: 10,
  },
  videoTitle: {
    color: colors.heading,
    fontSize: 16,
    fontWeight: '600',
  },
  videoSub: { color: colors.muted, fontSize: 13, marginTop: -4 },
  dobRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
  },
  dobCol: { flex: 0.9 },
  dobColWide: { flex: 1.4 },
  photoGrid: { flexDirection: 'row', gap: 10 },
  maskRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  photoColumn: { flex: 1 },
  photoSlot: {
    aspectRatio: 3 / 4,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    backgroundColor: colors.soft,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoFrame: { width: '100%', height: '100%' },
  photoEditBadge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(20,9,16,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  photoEditBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '800',
  },
  addPhotoWrap: { alignItems: 'center', gap: 4 },
  addPhoto: { color: colors.plumMid, fontWeight: '800', fontSize: 28 },
  addPhotoHint: { color: colors.muted, fontSize: 11, fontWeight: '600' },
  primaryAction: { width: '100%', marginTop: spacing.lg },
  loginFooter: {
    marginTop: 8,
    paddingTop: 8,
    alignItems: 'center',
    gap: 4,
  },
  loginMuted: {
    color: colors.muted,
    fontSize: 14,
  },
  loginLink: {
    color: colors.plumMid,
    fontWeight: '800',
    fontSize: 15,
    textDecorationLine: 'underline',
  },
  mt: { marginTop: 10 },
  success: { alignItems: 'center', gap: 8, padding: 28 },
  check: { color: colors.success, fontSize: 42, fontWeight: '800' },
  termsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 8 },
  termsPanel: {
    marginTop: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    gap: 10,
  },
  termsAcceptInner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  termsKicker: {
    color: colors.accentText,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  termsAcceptError: {
    borderColor: 'rgba(255, 90, 110, 0.55)',
    backgroundColor: 'rgba(255, 70, 90, 0.08)',
  },
  termsInlineLink: {
    color: colors.accentText,
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
  termsLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
    marginLeft: 32,
  },
  termsLink: { color: colors.accentText, fontSize: 13, fontWeight: '700' },
  termsDot: { color: colors.softText, fontSize: 13 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkboxOn: { backgroundColor: '#e91e63', borderColor: '#e91e63' },
  checkboxMark: { color: '#fff', fontWeight: '800', fontSize: 13 },
  termsText: { flex: 1, color: colors.heading, fontSize: 14, lineHeight: 20 },
  agreeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 4,
  },
  agreeBox: {
    width: 14,
    height: 14,
    marginTop: 1,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: colors.softText,
    alignItems: 'center',
    justifyContent: 'center',
  },
  agreeBoxOn: { backgroundColor: colors.softText, borderColor: colors.softText },
  agreeBoxError: { borderColor: 'rgba(255, 90, 110, 0.8)' },
  agreeMark: { color: colors.bg, fontSize: 9, fontWeight: '700', lineHeight: 11 },
  agreeText: { flex: 1, color: colors.softText, fontSize: 11, lineHeight: 15, fontWeight: '400' },
  agreeLink: { color: colors.softText, fontSize: 11, textDecorationLine: 'underline' },
  legalScreen: { flex: 1, backgroundColor: colors.bg },
  legalBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  legalTitle: { flex: 1, color: colors.heading, fontSize: 16, fontWeight: '600' },
  legalClose: { color: colors.accentText, fontSize: 14, fontWeight: '600' },
  legalBody: { paddingHorizontal: 16, paddingBottom: 32, gap: 12 },
  legalPara: { color: colors.muted, fontSize: 14, lineHeight: 21 },

  genderGrid: { flexDirection: 'row', gap: 12 },
  genderCard: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
    paddingVertical: 18,
    paddingHorizontal: 10,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: colors.soft,
  },
  genderCardOn: {
    borderColor: '#ff4b91',
    backgroundColor: 'rgba(255, 75, 145, 0.12)',
  },
  genderOrb: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  genderOrbOn: { backgroundColor: '#ff4b91' },
  genderSymbol: { fontSize: 28, color: colors.muted },
  genderSymbolOn: { color: '#fff' },
  genderTitle: { fontSize: 15, fontWeight: '600', color: colors.heading },
  genderTitleOn: { color: '#ff8fab' },
  genderNote: { color: '#ff8fab', fontWeight: '600', fontSize: 13, marginTop: 4 },
  langCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: colors.soft,
  },
  langCardOn: {
    borderColor: '#ff4b91',
    backgroundColor: 'rgba(255, 75, 145, 0.12)',
  },
  langGlyph: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 75, 145, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  langGlyphText: { color: '#ff8fab', fontWeight: '800', fontSize: 18 },
  langName: { color: '#fff7fb', fontWeight: '600', fontSize: 15 },
  langNative: { color: '#d5c6d0', fontSize: 13, marginTop: 2 },
  langCheck: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#ff4b91',
    alignItems: 'center',
    justifyContent: 'center',
  },
  langCheckMark: { color: '#fff', fontWeight: '800' },
  locationOverlay: {
    flex: 1,
    backgroundColor: 'rgba(8, 4, 12, 0.72)',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  locationCard: {
    borderRadius: 20,
    padding: 20,
    gap: 12,
    backgroundColor: colors.soft,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  locationTitle: {
    color: colors.heading,
    fontSize: 20,
    fontWeight: '600',
  },
  locationCopy: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  locationHint: {
    color: '#ff8fab',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  locationSecondary: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  locationSecondaryText: {
    color: colors.softText,
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  aboutRoot: {
    gap: 22,
  },
  aboutTitle: {
    color: colors.heading,
    fontSize: 20,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  aboutBlock: {
    gap: 14,
  },
  aboutInterests: {
    gap: 12,
    paddingTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  aboutInterestsLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  interestWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  interestChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: colors.elev,
  },
  interestChipOn: {
    borderColor: 'rgba(255, 75, 145, 0.7)',
    backgroundColor: 'rgba(255, 75, 145, 0.16)',
  },
  interestChipText: { color: colors.muted, fontWeight: '600', fontSize: 13 },
  interestChipTextOn: { color: '#ff8fab', fontWeight: '700' },
});
