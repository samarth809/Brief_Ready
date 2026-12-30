import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Sparkles,
  FileText,
  MessageSquare,
  Calendar,
  Share2,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  Clock,
  ChevronRight,
  Copy,
  Check,
  RotateCcw,
  Send,
  X,
  LayoutDashboard,
  FolderKanban,
  ArrowRight,
  ShieldCheck,
  Terminal,
  Zap,
  Printer,
  Download,
  Upload,
  CopyPlus,
  Edit3
} from 'lucide-react';

// ==========================================
// 1. CONSTANTS & HELPERS
// ==========================================
const STORAGE_KEY = 'briefready_v2_projects';
const CHARS = '!<>-_\\/[]{}—=+*^?#ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const AI_ENDPOINT = '/api/analyze'; // Secure backend proxy endpoint

function safeId(prefix = 'id') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

// Timezone-safe YYYY-MM-DD date offset from local today
function addDaysISO(days) {
  const d = new Date();
  const local = new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
  const y = local.getFullYear();
  const m = String(local.getMonth() + 1).padStart(2, '0');
  const day = String(local.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isVagueAnswer(answer) {
  const lower = answer.trim().toLowerCase();
  if (lower.length < 3) return true;
  return /^(idk|i don'?t know|not sure|maybe|later|tbd|n\/a|depends|will tell|soon|anything|whatever)$/i.test(lower);
}

function calculateClarityScore(project) {
  if (!project) return 0;
  const totalQs = project.questions?.length || 0;
  const answeredQs = (project.questions || []).filter((q) => q.status === 'answered').length;
  const confirmedCount = (project.confirmed || []).length;
  const unclearCount = (project.unclear || []).length;
  const contradictionCount = (project.contradictions || []).length;

  const questionScore = totalQs === 0 ? 40 : (answeredQs / totalQs) * 50;
  const confirmedBonus = Math.min(35, confirmedCount * 7);
  const clarityPenalty = Math.min(25, unclearCount * 4 + contradictionCount * 8);
  const raw = Math.round(questionScore + confirmedBonus + 15 - clarityPenalty);
  return Math.max(0, Math.min(100, raw));
}

function sanitizeProject(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const now = new Date().toISOString();
  const normalizeArr = (arr, fallbackPrefix) =>
    Array.isArray(arr)
      ? arr
          .map((item) => {
            if (typeof item === 'string') return { id: safeId(fallbackPrefix), text: item.trim() };
            if (item && typeof item.text === 'string' && item.text.trim()) {
              return { ...item, id: item.id || safeId(fallbackPrefix), text: item.text.trim() };
            }
            return null;
          })
          .filter(Boolean)
      : [];

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : safeId('proj'),
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Untitled Project',
    category: typeof raw.category === 'string' && raw.category ? raw.category : 'Custom Project',
    overview: typeof raw.overview === 'string' ? raw.overview : '',
    originalRequest: typeof raw.originalRequest === 'string' ? raw.originalRequest : '',
    analysisMode: typeof raw.analysisMode === 'string' ? raw.analysisMode : 'Smart Rule-Based Engine',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    confirmed: normalizeArr(raw.confirmed, 'c'),
    unclear: normalizeArr(raw.unclear, 'u'),
    missing: normalizeArr(raw.missing, 'm'),
    contradictions: normalizeArr(raw.contradictions, 'x'),
    assumptions: normalizeArr(raw.assumptions, 'a'),
    deliverables: Array.isArray(raw.deliverables)
      ? raw.deliverables
          .filter((d) => d && typeof d.text === 'string' && d.text.trim())
          .map((d) => ({ id: d.id || safeId('d'), text: d.text.trim(), done: Boolean(d.done) }))
      : [],
    questions: Array.isArray(raw.questions)
      ? raw.questions
          .filter((q) => q && typeof q.text === 'string' && q.text.trim())
          .map((q) => ({
            id: q.id || safeId('q'),
            text: q.text.trim(),
            answer: typeof q.answer === 'string' ? q.answer : '',
            status: q.status === 'answered' || q.status === 'incomplete' ? q.status : 'pending'
          }))
      : [],
    chat: Array.isArray(raw.chat)
      ? raw.chat.filter((m) => m && typeof m.text === 'string' && (m.role === 'user' || m.role === 'assistant'))
      : [],
    tasks: Array.isArray(raw.tasks)
      ? raw.tasks
          .filter((t) => t && typeof t.title === 'string' && t.title.trim())
          .map((t) => ({
            id: t.id || safeId('task'),
            milestone: typeof t.milestone === 'string' ? t.milestone : 'Phase 1: Discovery & Scope',
            title: t.title.trim(),
            desc: typeof t.desc === 'string' ? t.desc : '',
            priority: ['High', 'Medium', 'Low'].includes(t.priority) ? t.priority : 'Medium',
            deadline: typeof t.deadline === 'string' && t.deadline ? t.deadline : addDaysISO(7),
            confirmed: Boolean(t.confirmed),
            done: Boolean(t.done)
          }))
      : []
  };
}

async function copyToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

// ==========================================
// 2. HACKER TEXT SCRAMBLE COMPONENT
// ==========================================
function HackerText({ text, className = '', speed = 26 }) {
  const [display, setDisplay] = useState(text);
  const timerRef = useRef(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setDisplay(text);
      return;
    }

    let iteration = 0;
    clearInterval(timerRef.current);

    timerRef.current = setInterval(() => {
      setDisplay(
        text
          .split('')
          .map((char, idx) => {
            if (char === ' ') return ' ';
            if (idx < iteration) return text[idx];
            return CHARS[Math.floor(Math.random() * CHARS.length)];
          })
          .join('')
      );

      if (iteration >= text.length) {
        clearInterval(timerRef.current);
        setDisplay(text);
      }
      iteration += 0.65;
    }, speed);

    return () => clearInterval(timerRef.current);
  }, [text, speed]);

  return <span className={`font-mono tracking-tight ${className}`}>{display}</span>;
}

// ==========================================
// 3. SMART DYNAMIC RULE-BASED ANALYZER
// ==========================================
function analyzeRequest(rawInput) {
  const text = rawInput.trim();
  const lower = text.toLowerCase();

  const confirmed = [];
  const unclear = [];
  const missing = [];
  const contradictions = [];
  const assumptions = [];
  const deliverables = [];
  const questions = [];

  const domains = [
    {
      key: 'ecommerce',
      match: /e-?commerce|shop|store|cart|checkout|product|sell|payment|stripe|razorpay/,
      label: 'E-Commerce / Online Store',
      conf: 'An online store or e-commerce platform is required.',
      deliv: ['Product catalog & category pages', 'Shopping cart & checkout flow', 'Order confirmation system'],
      miss: ['Payment gateway preference (e.g., Razorpay, Stripe, COD)', 'Number of products / SKUs to list initially', 'Shipping, tax, and return policy rules'],
      qs: ['Which payment gateway should be integrated?', 'Roughly how many products will be listed at launch?', 'Who will handle product images, prices, and descriptions?']
    },
    {
      key: 'mobile',
      match: /mobile app|android|ios|flutter|react native|apk|app store|play store/,
      label: 'Mobile Application',
      conf: 'A mobile application is requested.',
      deliv: ['Interactive mobile UI screens', 'Core navigation & state management', 'Installable build (APK / TestFlight)'],
      miss: ['Target platform (Android only, iOS only, or both)', 'Offline mode / push notification requirements', 'App Store / Play Store developer account ownership'],
      qs: ['Should the app target Android, iOS, or both?', 'Are push notifications or offline access needed?', 'Do you already have developer accounts for publishing?']
    },
    {
      key: 'dashboard',
      match: /dashboard|admin|saas|analytics|crm|portal|management|system|tracker|approval|billing/,
      label: 'Web App / Management System',
      conf: 'A web-based dashboard, portal, or management system is requested.',
      deliv: ['Role-based dashboard interface', 'Data tables, forms & status workflows', 'Backend database integration'],
      miss: ['Exact user roles and permission levels', 'Required reports, exports (PDF/CSV), or charts', 'Existing data to migrate or import'],
      qs: ['How many user roles (e.g., Admin, Staff, Viewer) are needed?', 'What specific data reports or exports must the system produce?', 'Will users need email/OTP login or SSO?']
    },
    {
      key: 'portfolio',
      match: /portfolio|personal site|resume|cv|showcase|freelancer/,
      label: 'Portfolio Website',
      conf: 'A personal or business portfolio website is required.',
      deliv: ['Hero & About section', 'Filterable projects / case studies showcase', 'Contact form & social links'],
      miss: ['Number of projects/case studies to feature', 'Custom domain & hosting preference', 'Whether a blog or downloadable resume is needed'],
      qs: ['How many projects do you want showcased at launch?', 'Do you already own a domain name?', 'Do you have your bio, photos, and project write-ups ready?']
    },
    {
      key: 'ai',
      match: /\bai\b|chatbot|bot|gpt|gemini|llm|automation|\bml\b|machine learning/,
      label: 'AI / Automation Tool',
      conf: 'AI-powered or automated functionality is requested.',
      deliv: ['AI prompt/response interface', 'Fallback / error handling flow', 'Secure backend API proxy layer'],
      miss: ['AI provider & API key ownership / usage budget', 'Expected response accuracy & data privacy rules', 'Rate limiting or user quota requirements'],
      qs: ['Which AI model/API do you prefer, and who will cover API usage costs?', 'Are there any data privacy or compliance restrictions?', 'What should happen if the AI service is temporarily unavailable?']
    },
    {
      key: 'website',
      match: /website|web page|landing page|site|\bweb\b/,
      label: 'Website / Landing Page',
      conf: 'A website or landing page is required.',
      deliv: ['Responsive frontend UI (Desktop & Mobile)', 'Core content & call-to-action sections', 'Basic SEO & deployment setup'],
      miss: ['Exact number of pages or sections', 'Content provider (text, images, branding)', 'Contact form / CMS / newsletter requirements'],
      qs: ['How many pages are required?', 'Who will provide the written content and images?', 'Do you need a contact form or admin panel to edit text later?']
    }
  ];

  const matchedDomains = domains.filter((d) => d.match.test(lower));
  if (matchedDomains.length === 0) {
    confirmed.push(`Core project request stated: "${text.slice(0, 120)}${text.length > 120 ? '...' : ''}"`);
    deliverables.push('Requirements specification & UI wireframe', 'Core functional prototype', 'Testing & deployment handover');
    missing.push('Target platform (web, mobile, desktop)', 'Primary user persona and key goals', 'Exact scope and completion criteria');
    questions.push('Who are the primary users for this project?', 'Which platform should this be built for?', 'What are the 3 most important features for version 1?');
  } else {
    matchedDomains.forEach((d) => {
      confirmed.push(d.conf);
      deliverables.push(...d.deliv);
      missing.push(...d.miss);
      questions.push(...d.qs);
    });
  }

  if (/\bsimple\b|\bminimal\b/.test(lower) && /\b(ai|e-?commerce|enterprise|full-?stack|scalable|multi-?role)\b/.test(lower)) {
    contradictions.push('Request asks for a "simple/minimal" build while also mentioning complex capabilities (AI, e-commerce, enterprise, or multi-role).');
    questions.push('Which advanced features are mandatory for v1 versus optional for later phases?');
  }
  if (/\b(cheap|low budget|free)\b/.test(lower) && /\b(urgent|asap|tomorrow|quickly|fast)\b/.test(lower)) {
    contradictions.push('Tight timeline ("quickly/ASAP") conflicts with low/zero budget expectations without reducing scope.');
  }
  if (/\boffline\b/.test(lower) && /\b(real-?time|live|sync)\b/.test(lower)) {
    contradictions.push('Both offline operation and real-time live syncing are mentioned; conflict-resolution rules need definition.');
  }

  const pageMatch = lower.match(/(\d+)\s*(pages?|screens?|modules?|sections?|roles?)/);
  if (pageMatch) confirmed.push(`Scope mentions ${pageMatch[1]} ${pageMatch[2]}.`);

  const timeMatch = lower.match(/(\d+)\s*(days?|weeks?|months?|hours?)/);
  if (timeMatch) {
    confirmed.push(`Requested timeframe mentioned: ${timeMatch[1]} ${timeMatch[2]}.`);
  } else if (/quick|fast|asap|urgent|soon|tomorrow|immediately/.test(lower)) {
    unclear.push('Timeline wording is vague (e.g., "quickly" / "ASAP") without a calendar date.');
    missing.push('Exact launch deadline and milestone dates.');
    questions.push('What is the exact target launch date?');
  } else {
    missing.push('Exact project deadline or target launch date.');
    questions.push('What is your expected deadline for the first version?');
  }

  const budgetMatch = text.match(/([$₹€£]\s?[\d,]+(?:\.\d+)?|\d[\d,]*\s?(?:usd|inr|rs|rupees|dollars))/i);
  if (budgetMatch) {
    confirmed.push(`Budget mentioned: ${budgetMatch[0]}.`);
  } else {
    missing.push('Approved budget range and payment milestones.');
    questions.push('Do you have a target budget range for this project?');
  }

  const vagueWords = [
    { word: 'modern', note: 'Meaning of "modern" (minimalist, dark neon, corporate, 3D, etc.).' },
    { word: 'clean', note: 'Meaning of "clean" (layout density, color palette, typography).' },
    { word: 'simple', note: 'Meaning of "simple" (minimal features vs. minimal visual design).' },
    { word: 'professional', note: 'Meaning of "professional" (target audience and brand tone).' },
    { word: 'beautiful', note: 'Subjective visual expectation for "beautiful" (needs reference links).' },
    { word: 'fast', note: 'Meaning of "fast" (delivery speed vs. page load performance).' },
    { word: 'responsive', note: 'Target breakpoints for "responsive" (mobile, tablet, desktop).' },
    { word: 'scalable', note: 'Expected traffic/user volume to define "scalable".' },
    { word: 'secure', note: 'Specific security standards needed (auth, encryption, compliance).' }
  ];

  vagueWords.forEach(({ word, note }) => {
    if (new RegExp(`\\b${word}\\b`, 'i').test(text)) {
      if (['modern', 'clean', 'responsive'].includes(word)) {
        confirmed.push(`Desired attribute mentioned: "${word}".`);
      }
      unclear.push(note);
    }
  });

  const techMatches = text.match(
    /\b(react|next\.?js|vue|angular|html|css|tailwind|javascript|node|express|php|laravel|mysql|mongodb|firebase|supabase|python|django|flask|wordpress|shopify|figma)\b/gi
  );
  if (techMatches) {
    confirmed.push(`Preferred technologies mentioned: ${[...new Set(techMatches)].join(', ')}.`);
  } else {
    assumptions.push('No specific tech stack was named; modern web standards will be proposed for approval.');
  }

  if (!/logo|brand|color|theme|font|figma|design/.test(lower)) {
    missing.push('Brand guidelines (logo, color palette, typography, reference sites).');
    questions.push('Do you already have a logo, brand colors, or reference websites you like?');
  }
  if (!/host|domain|deploy|vercel|netlify|server/.test(lower)) {
    assumptions.push('Hosting and domain setup are assumed to be client-owned unless requested.');
  }
  assumptions.push('Any feature not explicitly written in the request is excluded until confirmed.');
  missing.push('Definition of project completion & sign-off criteria.');
  questions.push('What defines a successful "done" launch for you?');

  const uniq = (arr) => [...new Set(arr)];
  const primaryLabel = matchedDomains[0]?.label || 'Custom Software Project';
  const titleWords = text.replace(/[^a-zA-Z0-9\s]/g, '').split(/\s+/).filter(Boolean).slice(0, 5).join(' ');
  const projectTitle = titleWords ? `${titleWords}${text.split(/\s+/).length > 5 ? '...' : ''}` : primaryLabel;

  return {
    title: projectTitle.charAt(0).toUpperCase() + projectTitle.slice(1),
    category: primaryLabel,
    overview: `Structured analysis of a ${primaryLabel.toLowerCase()} request. Separates verified facts from vague wording, contradictions, missing details, and unconfirmed assumptions.`,
    confirmed: uniq(confirmed).map((t) => ({ id: safeId('c'), text: t, isNew: false })),
    unclear: uniq(unclear).map((t) => ({ id: safeId('u'), text: t })),
    missing: uniq(missing).map((t) => ({ id: safeId('m'), text: t })),
    contradictions: uniq(contradictions).map((t) => ({ id: safeId('x'), text: t })),
    assumptions: uniq(assumptions).map((t) => ({ id: safeId('a'), text: t })),
    deliverables: uniq(deliverables).map((t) => ({ id: safeId('d'), text: t, done: false })),
    questions: uniq(questions).map((q) => ({ id: safeId('q'), text: q, answer: '', status: 'pending' }))
  };
}

async function analyzeWithBackendAI(rawInput, signal) {
  try {
    const res = await fetch(AI_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestText: rawInput }),
      signal
    });
    if (!res.ok) throw new Error(`Backend returned ${res.status}`);
    const data = await res.json();
    const validated = sanitizeProject({
      ...data,
      originalRequest: rawInput,
      analysisMode: 'AI Analysis (Backend Proxy)'
    });
    if (!validated || validated.confirmed.length === 0) throw new Error('Invalid AI payload');
    return { result: validated, mode: 'AI Analysis (Backend Proxy)' };
  } catch {
    return { result: analyzeRequest(rawInput), mode: 'Smart Rule-Based Engine' };
  }
}

function generateDefaultPlan(project) {
  const baseTasks = [
    { milestone: 'Phase 1: Discovery & Scope', title: 'Confirm pending client clarifications', desc: 'Resolve unclear wording, contradictions, and missing requirements.', priority: 'High', offsetDays: 2 }
  ];
  if (project.contradictions?.length > 0) {
    baseTasks.push({
      milestone: 'Phase 1: Discovery & Scope',
      title: 'Resolve scope/budget contradictions',
      desc: 'Align client expectations on conflicting requirements before design starts.',
      priority: 'High',
      offsetDays: 2
    });
  }
  baseTasks.push(
    { milestone: 'Phase 1: Discovery & Scope', title: 'Finalize deliverables & sign-off criteria', desc: 'Lock feature scope and confirm what "done" means before building.', priority: 'High', offsetDays: 3 },
    { milestone: 'Phase 2: Design & Architecture', title: 'Create UI wireframes / visual direction', desc: 'Share layout concepts to align on style, colors, and structure.', priority: 'Medium', offsetDays: 5 },
    { milestone: 'Phase 3: Development & Build', title: `Build core ${project.category || 'project'} features`, desc: 'Implement confirmed deliverables and responsive layouts.', priority: 'High', offsetDays: 10 },
    { milestone: 'Phase 4: QA & Handover', title: 'Testing, client review & launch', desc: 'Verify desktop/mobile responsiveness, fix bugs, and deploy.', priority: 'Medium', offsetDays: 14 }
  );
  return baseTasks.map((t) => ({
    id: safeId('task'),
    milestone: t.milestone,
    title: t.title,
    desc: t.desc,
    priority: t.priority,
    deadline: addDaysISO(t.offsetDays),
    confirmed: false,
    done: false
  }));
}

const DEMO_REQUEST = 'Build a modern e-commerce website quickly.';

function createDemoProject() {
  const analysis = analyzeRequest(DEMO_REQUEST);
  return {
    id: 'demo-briefready-2',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    originalRequest: DEMO_REQUEST,
    analysisMode: 'Demo Mode (Rule-Based)',
    ...analysis,
    chat: [
      {
        id: safeId('msg'),
        role: 'assistant',
        text: 'Welcome to BriefReady Assistant! Select a pending question on the left and enter the client answer. Complete answers move to Confirmed Requirements; vague answers stay flagged as Incomplete.'
      }
    ],
    tasks: generateDefaultPlan(analysis)
  };
}

// ==========================================
// 4. MAIN APPLICATION
// ==========================================
export default function App() {
  const [storageWarning, setStorageWarning] = useState('');
  const [projects, setProjects] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const valid = parsed.map(sanitizeProject).filter(Boolean);
          if (valid.length > 0) return valid;
        }
      }
    } catch {}
    return [createDemoProject()];
  });

  const [activeId, setActiveId] = useState(() => projects[0]?.id || null);
  const [view, setView] = useState('dashboard');
  const [requestInput, setRequestInput] = useState('');
  const [inputError, setInputError] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [activeQuestionId, setActiveQuestionId] = useState(null);
  const [newDeliverable, setNewDeliverable] = useState('');
  const [newTask, setNewTask] = useState({
    milestone: 'Phase 3: Development & Build',
    title: '',
    desc: '',
    priority: 'Medium',
    deadline: addDaysISO(7)
  });
  const [toast, setToast] = useState('');

  const fileInputRef = useRef(null);
  const abortRef = useRef(null);
  const toastTimerRef = useRef(null);
  const mountedRef = useRef(true);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeId) || projects[0] || null,
    [projects, activeId]
  );

  useEffect(() => {
    if (projects.length > 0 && !projects.some((p) => p.id === activeId)) {
      setActiveId(projects[0].id);
    } else if (projects.length === 0 && activeId !== null) {
      setActiveId(null);
    }
  }, [projects, activeId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
      setStorageWarning('');
    } catch {
      setStorageWarning('Browser storage is full or blocked. Export a JSON backup to avoid losing changes.');
    }
  }, [projects]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setDeleteTarget(null);
        setEditingTitle(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimeout(toastTimerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const showToast = useCallback((msg) => {
    clearTimeout(toastTimerRef.current);
    setToast(msg);
    toastTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setToast('');
    }, 2800);
  }, []);

  const updateActive = useCallback(
    (updater) => {
      if (!activeProject) return;
      setProjects((prev) =>
        prev.map((p) =>
          p.id === activeProject.id ? { ...updater(p), updatedAt: new Date().toISOString() } : p
        )
      );
    },
    [activeProject]
  );

  const handleGenerate = async (sampleText) => {
    if (isAnalyzing) return;
    const text = (sampleText ?? requestInput).trim();
    if (text.length < 8) {
      setInputError('Please enter at least 8 characters describing the project request.');
      return;
    }
    setInputError('');
    setIsAnalyzing(true);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const { result, mode } = await analyzeWithBackendAI(text, controller.signal);
    if (!mountedRef.current) return;

    const newProj = sanitizeProject({
      ...result,
      id: safeId('proj'),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      originalRequest: text,
      analysisMode: mode,
      chat: [
        {
          id: safeId('msg'),
          role: 'assistant',
          text: `Analyzed "${result.title}" (${mode}). Found ${result.confirmed.length} confirmed requirements, ${result.unclear.length} unclear statements, ${result.contradictions?.length || 0} contradictions, and ${result.questions.length} questions.`
        }
      ],
      tasks: []
    });

    setProjects((prev) => [newProj, ...prev]);
    setActiveId(newProj.id);
    setRequestInput('');
    setIsAnalyzing(false);
    setView('brief');
    showToast(`Brief created (${mode})`);
  };

  const duplicateProject = (proj) => {
    const copy = sanitizeProject({
      ...proj,
      id: safeId('proj'),
      title: `${proj.title} (Copy)`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    setProjects((prev) => [copy, ...prev]);
    setActiveId(copy.id);
    showToast('Project duplicated.');
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const remaining = projects.filter((p) => p.id !== deleteTarget);
    setProjects(remaining);
    setDeleteTarget(null);
    if (remaining.length === 0) setView('new');
    showToast('Project deleted.');
  };

  const exportBackupJSON = () => {
    const blob = new Blob([JSON.stringify({ version: '2.0', exportedAt: new Date().toISOString(), projects }, null, 2)], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `briefready-backup-${addDaysISO(0)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('JSON backup downloaded.');
  };

  const handleImportJSON = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.projects) ? parsed.projects : [];
        const valid = arr.map(sanitizeProject).filter(Boolean);
        if (valid.length === 0) throw new Error('No valid projects');
        setProjects(valid);
        setActiveId(valid[0].id);
        setView('dashboard');
        showToast(`Restored ${valid.length} project(s).`);
      } catch {
        showToast('Invalid JSON backup file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const submitAnswer = (qId, answerText, sourceLabel = 'BriefReady Assistant') => {
    const clean = answerText.trim();
    if (!clean || !activeProject) return;
    const q = activeProject.questions.find((item) => item.id === qId);
    if (!q) return;

    const incomplete = isVagueAnswer(clean);

    updateActive((p) => ({
      ...p,
      confirmed: incomplete
        ? p.confirmed
        : [...p.confirmed, { id: safeId('c'), text: `${q.text} → ${clean}`, isNew: true }],
      questions: p.questions.map((item) =>
        item.id === qId ? { ...item, answer: clean, status: incomplete ? 'incomplete' : 'answered' } : item
      ),
      chat: [
        ...p.chat,
        { id: safeId('msg'), role: 'user', text: `${q.text}\nAnswer: ${clean}` },
        {
          id: safeId('msg'),
          role: 'assistant',
          text: incomplete
            ? `Saved via ${sourceLabel}, but flagged as INCOMPLETE because "${clean}" is still vague. Please provide a concrete detail before locking scope.`
            : `Updated via ${sourceLabel}: Confirmed and added to Confirmed Requirements.`
        }
      ]
    }));

    setChatInput('');
    setActiveQuestionId(null);
    showToast(incomplete ? 'Flagged as incomplete — needs specifics.' : 'Confirmed requirement added!');
  };

  const handleCopyBrief = async () => {
    if (!activeProject) return;
    const lines = [
      `PROJECT BRIEF: ${activeProject.title}`,
      `Category: ${activeProject.category}`,
      `Clarity Score: ${calculateClarityScore(activeProject)}%`,
      `Original Request: "${activeProject.originalRequest}"`,
      '',
      `OVERVIEW:\n${activeProject.overview}`,
      '',
      'CONFIRMED REQUIREMENTS:',
      ...activeProject.confirmed.map((i) => `- ${i.text}${i.isNew ? ' [NEWLY CONFIRMED]' : ''}`),
      '',
      ...(activeProject.contradictions?.length
        ? ['CONTRADICTIONS:', ...activeProject.contradictions.map((i) => `- ${i.text}`), '']
        : []),
      'UNCLEAR STATEMENTS:',
      ...activeProject.unclear.map((i) => `- ${i.text}`),
      '',
      'MISSING DETAILS:',
      ...activeProject.missing.map((i) => `- ${i.text}`),
      '',
      'POSSIBLE ASSUMPTIONS (Unconfirmed):',
      ...activeProject.assumptions.map((i) => `- ${i.text}`),
      '',
      'DELIVERABLES CHECKLIST:',
      ...activeProject.deliverables.map((d) => `[${d.done ? 'x' : ' '}] ${d.text}`),
      '',
      'CLIENT CLARIFICATION QUESTIONS:',
      ...activeProject.questions.map(
        (q) => `- (${q.status.toUpperCase()}) ${q.text}${q.answer ? ` => ${q.answer}` : ''}`
      )
    ];
    const ok = await copyToClipboard(lines.join('\n'));
    if (ok) {
      setCopied(true);
      setTimeout(() => {
        if (mountedRef.current) setCopied(false);
      }, 2000);
      showToast('Brief copied to clipboard!');
    } else {
      showToast('Copy failed — please select and copy manually.');
    }
  };

  const stats = useMemo(() => {
    const total = projects.length;
    const pendingQuestions = projects.reduce(
      (acc, p) => acc + p.questions.filter((q) => q.status !== 'answered').length,
      0
    );
    const completedBriefs = projects.filter(
      (p) => p.questions.length > 0 && p.questions.every((q) => q.status === 'answered')
    ).length;
    const totalTasks = projects.reduce((acc, p) => acc + (p.tasks?.length || 0), 0);
    return { total, pendingQuestions, completedBriefs, totalTasks };
  }, [projects]);

  const activeClarityScore = useMemo(() => calculateClarityScore(activeProject), [activeProject]);

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'new', label: 'New Request', icon: Plus },
    { id: 'brief', label: 'Project Brief', icon: FileText, disabled: !activeProject },
    { id: 'chat', label: 'Clarification AI', icon: MessageSquare, disabled: !activeProject },
    { id: 'planner', label: 'Project Planner', icon: Calendar, disabled: !activeProject },
    { id: 'review', label: 'Client Review', icon: Share2, disabled: !activeProject }
  ];

  return (
    <div className="min-h-screen bg-[#050810] text-cyan-50 font-sans relative overflow-x-hidden selection:bg-cyan-400/30 selection:text-cyan-200">
      <style>{`
        .cyber-grid {
          background-image:
            linear-gradient(rgba(0, 240, 255, 0.06) 1px, transparent 1px),
            linear-gradient(90deg, rgba(0, 240, 255, 0.06) 1px, transparent 1px);
          background-size: 42px 42px;
        }
        .scanlines {
          background: repeating-linear-gradient(0deg, rgba(0,0,0,0.14) 0px, rgba(0,0,0,0.14) 1px, transparent 1px, transparent 3px);
        }
        .neon-card {
          background: rgba(10, 16, 32, 0.84);
          backdrop-filter: blur(12px);
          border: 1px solid rgba(0, 240, 255, 0.22);
          box-shadow: 0 0 24px rgba(0, 240, 255, 0.06), inset 0 1px 0 rgba(255,255,255,0.04);
        }
        .neon-card:hover {
          border-color: rgba(0, 240, 255, 0.45);
          box-shadow: 0 0 28px rgba(0, 240, 255, 0.14);
        }
        .neon-glow-text {
          text-shadow: 0 0 12px rgba(0, 240, 255, 0.65), 0 0 28px rgba(168, 85, 247, 0.35);
        }
        @keyframes blink { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
        .cursor-blink { animation: blink 1s step-end infinite; }
        @media (prefers-reduced-motion: reduce) { .cursor-blink { animation: none; } }
        @media print {
          body, .min-h-screen { background: #ffffff !important; color: #0f172a !important; }
          .no-print, aside, .scanlines, .cyber-grid { display: none !important; }
          .print-area { background: #ffffff !important; color: #0f172a !important; box-shadow: none !important; border: 1px solid #cbd5e1 !important; }
          .print-area * { color: #0f172a !important; text-shadow: none !important; background: transparent !important; border-color: #cbd5e1 !important; }
        }
      `}</style>

      <div className="fixed inset-0 cyber-grid pointer-events-none opacity-80" />
      <div className="fixed inset-0 scanlines pointer-events-none opacity-35" />
      <div className="fixed top-[-120px] left-[-100px] w-[420px] h-[420px] rounded-full bg-cyan-500/15 blur-[120px] pointer-events-none" />
      <div className="fixed bottom-[-120px] right-[-100px] w-[420px] h-[420px] rounded-full bg-purple-600/15 blur-[120px] pointer-events-none" />

      <div className="relative z-10 flex flex-col lg:flex-row min-h-screen">
        {/* Sidebar */}
        <aside className="no-print w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-cyan-500/20 bg-[#070b16]/90 backdrop-blur-xl p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between lg:justify-start gap-2.5 px-2 py-3 mb-4 border-b border-cyan-500/15">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-cyan-400 to-purple-500 flex items-center justify-center shadow-[0_0_15px_rgba(0,240,255,0.45)]">
                  <Terminal className="w-5 h-5 text-slate-950" />
                </div>
                <div>
                  <div className="text-lg font-extrabold tracking-wide neon-glow-text text-cyan-300">
                    <HackerText text="BriefReady" speed={35} />
                    <span className="text-purple-400 text-xs font-mono ml-1.5 px-1.5 py-0.5 rounded border border-purple-500/40 bg-purple-500/10">2.0</span>
                  </div>
                  <p className="text-[10px] font-mono text-cyan-400/70 uppercase tracking-widest">Scope &amp; AI Planner</p>
                </div>
              </div>
              <div className="flex lg:hidden gap-1.5">
                <button type="button" onClick={exportBackupJSON} className="p-2 rounded-lg border border-cyan-500/30 text-cyan-300" title="Backup JSON">
                  <Download className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => fileInputRef.current?.click()} className="p-2 rounded-lg border border-purple-500/30 text-purple-300" title="Restore JSON">
                  <Upload className="w-4 h-4" />
                </button>
              </div>
            </div>

            <nav className="flex lg:flex-col gap-1.5 overflow-x-auto pb-2 lg:pb-0" aria-label="Main navigation">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={item.disabled}
                    onClick={() => setView(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
                      active
                        ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-400/50 shadow-[0_0_14px_rgba(0,240,255,0.2)]'
                        : 'text-slate-400 hover:text-cyan-200 hover:bg-cyan-500/5 border border-transparent'
                    } ${item.disabled ? 'opacity-35 cursor-not-allowed' : ''}`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <input ref={fileInputRef} type="file" accept="application/json" onChange={handleImportJSON} className="hidden" />
          <div className="hidden lg:block pt-4 border-t border-cyan-500/15 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={exportBackupJSON} className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-mono border border-cyan-500/30 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20">
                <Download className="w-3.5 h-3.5" /> Backup
              </button>
              <button type="button" onClick={() => fileInputRef.current?.click()} className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-mono border border-purple-500/30 bg-purple-500/10 text-purple-200 hover:bg-purple-500/20">
                <Upload className="w-3.5 h-3.5" /> Restore
              </button>
            </div>
            <p className="text-[11px] font-mono text-slate-500 px-1">
              AI Proxy: <span className="text-cyan-400">/api/analyze</span> (auto-fallback)
            </p>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          {storageWarning && (
            <div className="no-print mb-4 p-3 rounded-xl border border-amber-400/50 bg-amber-500/10 text-amber-200 text-xs font-mono">
              {storageWarning}
            </div>
          )}

          {activeProject && view !== 'dashboard' && view !== 'new' && (
            <div className="no-print flex flex-wrap items-center justify-between gap-3 mb-6 pb-4 border-b border-cyan-500/15">
              <div className="min-w-0">
                <p className="text-[11px] font-mono uppercase tracking-widest text-cyan-400/70">
                  {activeProject.analysisMode} • Clarity Score: <span className={activeClarityScore >= 70 ? 'text-emerald-300' : 'text-amber-300'}>{activeClarityScore}%</span>
                </p>
                {editingTitle ? (
                  <div className="flex items-center gap-2 mt-1">
                    <input
                      value={titleDraft}
                      onChange={(e) => setTitleDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && titleDraft.trim()) {
                          updateActive((p) => ({ ...p, title: titleDraft.trim() }));
                          setEditingTitle(false);
                        }
                      }}
                      className="bg-slate-950 border border-cyan-400 rounded px-2 py-1 text-sm text-white"
                      autoFocus
                    />
                    <button type="button" onClick={() => { if (titleDraft.trim()) updateActive((p) => ({ ...p, title: titleDraft.trim() })); setEditingTitle(false); }} className="text-xs font-mono px-2 py-1 rounded bg-cyan-400 text-slate-950 font-bold">
                      Save
                    </button>
                  </div>
                ) : (
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <HackerText text={activeProject.title} />
                    <button type="button" onClick={() => { setTitleDraft(activeProject.title); setEditingTitle(true); }} className="text-slate-400 hover:text-cyan-300" title="Rename project">
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <span className="cursor-blink text-cyan-400 font-mono">_</span>
                  </h2>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={handleCopyBrief} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono border border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20">
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy Brief'}
                </button>
                <button type="button" onClick={() => window.print()} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono border border-purple-500/40 bg-purple-500/10 text-purple-200 hover:bg-purple-500/20">
                  <Printer className="w-3.5 h-3.5" /> Export PDF
                </button>
                <button type="button" onClick={() => setView('new')} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono bg-gradient-to-r from-cyan-400 to-purple-500 text-slate-950 font-bold">
                  <RotateCcw className="w-3.5 h-3.5" /> New
                </button>
              </div>
            </div>
          )}

          {/* DASHBOARD */}
          {view === 'dashboard' && (
            <div className="space-y-6">
              <div className="neon-card rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                <div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono bg-cyan-500/10 text-cyan-300 border border-cyan-400/30 mb-3">
                    <Zap className="w-3.5 h-3.5" /> SYSTEM READY // BRIEFREADY 2.0
                  </span>
                  <h1 className="text-2xl sm:text-4xl font-extrabold neon-glow-text text-white">
                    <HackerText text="Turn Unclear Ideas Into Clear Project Plans." speed={22} />
                    <span className="cursor-blink text-cyan-400 font-mono">_</span>
                  </h1>
                  <p className="text-slate-300 text-sm sm:text-base mt-2 max-w-2xl">
                    Convert messy client requests into structured briefs, flag contradictions and incomplete answers, build milestone plans, and export clean PDFs.
                  </p>
                </div>
                <button type="button" onClick={() => setView('new')} className="shrink-0 flex items-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-400 to-purple-500 text-slate-950 font-bold text-sm shadow-[0_0_25px_rgba(0,240,255,0.35)] hover:scale-[1.02] transition">
                  <Plus className="w-4 h-4" /> Create New Project
                </button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Total Projects', value: stats.total, color: 'text-cyan-300', icon: FolderKanban },
                  { label: 'Open Clarifications', value: stats.pendingQuestions, color: 'text-amber-300', icon: HelpCircle },
                  { label: 'Completed Briefs', value: stats.completedBriefs, color: 'text-emerald-300', icon: ShieldCheck },
                  { label: 'Planned Tasks', value: stats.totalTasks, color: 'text-purple-300', icon: Calendar }
                ].map((kpi) => {
                  const Icon = kpi.icon;
                  return (
                    <div key={kpi.label} className="neon-card rounded-xl p-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-mono text-slate-400 uppercase">{kpi.label}</span>
                        <Icon className={`w-4 h-4 ${kpi.color}`} />
                      </div>
                      <div className={`text-3xl font-extrabold font-mono ${kpi.color}`}>{kpi.value}</div>
                    </div>
                  );
                })}
              </div>

              <div className="neon-card rounded-2xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold text-cyan-200 font-mono"><HackerText text="Recent Projects" /></h2>
                  <span className="text-xs font-mono text-slate-400">{projects.length} saved locally</span>
                </div>
                {projects.length === 0 ? (
                  <p className="text-sm text-slate-400 font-mono py-8 text-center">No projects yet. Click "Create New Project" to begin.</p>
                ) : (
                  <div className="space-y-3">
                    {projects.map((p) => {
                      const openQs = p.questions.filter((q) => q.status !== 'answered').length;
                      const score = calculateClarityScore(p);
                      return (
                        <div key={p.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-slate-900/70 border border-cyan-500/15 hover:border-cyan-400/40 transition">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-bold text-white truncate">{p.title}</h3>
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">{p.category}</span>
                              <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${score >= 70 ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30' : 'bg-amber-500/10 text-amber-300 border-amber-500/30'}`}>{score}% clarity</span>
                              {openQs > 0 && <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/30">{openQs} open Qs</span>}
                            </div>
                            <p className="text-xs text-slate-400 mt-1 truncate">"{p.originalRequest}"</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button type="button" onClick={() => { setActiveId(p.id); setView('brief'); }} className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-mono bg-cyan-500/15 text-cyan-200 border border-cyan-400/30 hover:bg-cyan-500/25">
                              Open <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" onClick={() => duplicateProject(p)} className="p-1.5 rounded-lg text-purple-300 border border-purple-500/30 hover:bg-purple-500/15" title="Duplicate project">
                              <CopyPlus className="w-4 h-4" />
                            </button>
                            <button type="button" onClick={() => setDeleteTarget(p.id)} className="p-1.5 rounded-lg text-rose-400 border border-rose-500/30 hover:bg-rose-500/15" title="Delete project">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* NEW REQUEST */}
          {view === 'new' && (
            <div className="max-w-3xl mx-auto space-y-6">
              <div className="text-center space-y-2 py-4">
                <h1 className="text-3xl sm:text-4xl font-extrabold neon-glow-text text-white">
                  <HackerText text="Analyze Client Request" />
                  <span className="cursor-blink text-cyan-400 font-mono">_</span>
                </h1>
                <p className="text-slate-300 text-sm">Paste any project request. BriefReady separates confirmed facts from assumptions and contradictions.</p>
              </div>
              <div className="neon-card rounded-2xl p-6 space-y-4">
                <textarea
                  value={requestInput}
                  onChange={(e) => { setRequestInput(e.target.value); setInputError(''); }}
                  rows={6}
                  placeholder='Example: "Build a simple AI e-commerce dashboard quickly on a low budget with 4 roles."'
                  className="w-full rounded-xl bg-slate-950/80 border border-cyan-500/30 focus:border-cyan-400 focus:outline-none p-4 text-sm text-cyan-50 placeholder:text-slate-500 font-mono"
                />
                {inputError && <p className="text-xs font-mono text-rose-400">{inputError}</p>}
                <div className="flex flex-wrap gap-2">
                  {[
                    'Build a modern website quickly.',
                    'Build a simple AI e-commerce website quickly on a low budget.',
                    'Need a React dashboard for college billing approvals with 4 roles and PDF reports.'
                  ].map((sample) => (
                    <button key={sample} type="button" onClick={() => { setRequestInput(sample); setInputError(''); }} className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-slate-900 border border-cyan-500/25 text-cyan-300 hover:bg-cyan-500/15">
                      Try: {sample.slice(0, 30)}...
                    </button>
                  ))}
                </div>
                <button type="button" onClick={() => handleGenerate()} disabled={isAnalyzing} className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-gradient-to-r from-cyan-400 to-purple-500 text-slate-950 font-bold text-sm shadow-[0_0_24px_rgba(0,240,255,0.35)] hover:opacity-95 disabled:opacity-60">
                  <Sparkles className="w-4 h-4" />
                  {isAnalyzing ? 'Analyzing Request...' : 'Generate Brief'}
                </button>
              </div>
            </div>
          )}

          {/* PROJECT BRIEF */}
          {view === 'brief' && activeProject && (
            <div className="print-area space-y-5">
              <div className="neon-card rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-mono uppercase tracking-wider text-cyan-300">Project Overview</h3>
                  <span className="text-[11px] font-mono text-slate-400">{activeProject.category}</span>
                </div>
                <textarea
                  value={activeProject.overview}
                  onChange={(e) => updateActive((p) => ({ ...p, overview: e.target.value }))}
                  rows={2}
                  className="w-full bg-slate-950/60 border border-cyan-500/20 rounded-lg p-3 text-sm text-slate-200 focus:border-cyan-400 focus:outline-none"
                />
                <div className="p-3 rounded-lg bg-slate-900/70 border-l-2 border-purple-400 text-xs font-mono text-slate-300">
                  <span className="text-purple-300 font-bold">ORIGINAL REQUEST:</span> "{activeProject.originalRequest}"
                </div>
              </div>

              {activeProject.contradictions?.length > 0 && (
                <div className="neon-card rounded-2xl p-5 border-rose-500/40 space-y-2">
                  <h3 className="flex items-center gap-2 font-mono text-sm font-bold text-rose-300">
                    <AlertTriangle className="w-4 h-4" /> Contradictions Detected ({activeProject.contradictions.length})
                  </h3>
                  {activeProject.contradictions.map((c) => (
                    <p key={c.id} className="text-xs font-mono text-rose-100 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">{c.text}</p>
                  ))}
                </div>
              )}

              <div className="grid md:grid-cols-2 gap-4">
                <SectionEditor
                  title={`Confirmed Requirements (${activeProject.confirmed.length})`}
                  color="emerald"
                  items={activeProject.confirmed}
                  onChange={(idx, val) => updateActive((p) => ({ ...p, confirmed: p.confirmed.map((c, i) => (i === idx ? { ...c, text: val } : c)) }))}
                  onAdd={(val) => updateActive((p) => ({ ...p, confirmed: [...p.confirmed, { id: safeId('c'), text: val, isNew: true }] }))}
                  onDelete={(id) => updateActive((p) => ({ ...p, confirmed: p.confirmed.filter((c) => c.id !== id) }))}
                />
                <SectionEditor
                  title={`Unclear Statements (${activeProject.unclear.length})`}
                  color="amber"
                  items={activeProject.unclear}
                  onChange={(idx, val) => updateActive((p) => ({ ...p, unclear: p.unclear.map((u, i) => (i === idx ? { ...u, text: val } : u)) }))}
                  onAdd={(val) => updateActive((p) => ({ ...p, unclear: [...p.unclear, { id: safeId('u'), text: val }] }))}
                  onDelete={(id) => updateActive((p) => ({ ...p, unclear: p.unclear.filter((u) => u.id !== id) }))}
                />
                <SectionEditor
                  title={`Missing Information (${activeProject.missing.length})`}
                  color="rose"
                  items={activeProject.missing}
                  onChange={(idx, val) => updateActive((p) => ({ ...p, missing: p.missing.map((m, i) => (i === idx ? { ...m, text: val } : m)) }))}
                  onAdd={(val) => updateActive((p) => ({ ...p, missing: [...p.missing, { id: safeId('m'), text: val }] }))}
                  onDelete={(id) => updateActive((p) => ({ ...p, missing: p.missing.filter((m) => m.id !== id) }))}
                />
                <SectionEditor
                  title="Possible Assumptions (Unconfirmed)"
                  color="purple"
                  items={activeProject.assumptions}
                  onChange={(idx, val) => updateActive((p) => ({ ...p, assumptions: p.assumptions.map((a, i) => (i === idx ? { ...a, text: val } : a)) }))}
                  onAdd={(val) => updateActive((p) => ({ ...p, assumptions: [...p.assumptions, { id: safeId('a'), text: val }] }))}
                  onDelete={(id) => updateActive((p) => ({ ...p, assumptions: p.assumptions.filter((a) => a.id !== id) }))}
                />
              </div>

              <div className="neon-card rounded-2xl p-5 space-y-3">
                <h3 className="font-mono text-sm font-bold text-cyan-300">Deliverables Checklist</h3>
                <div className="space-y-2">
                  {activeProject.deliverables.map((d) => (
                    <div key={d.id} className="flex items-center gap-3 p-2 rounded-lg bg-slate-950/50 border border-cyan-500/15">
                      <input type="checkbox" checked={d.done} onChange={() => updateActive((p) => ({ ...p, deliverables: p.deliverables.map((item) => (item.id === d.id ? { ...item, done: !item.done } : item)) }))} className="accent-cyan-400 w-4 h-4" />
                      <span className={`flex-1 text-sm ${d.done ? 'line-through text-slate-500' : 'text-slate-100'}`}>{d.text}</span>
                      <button type="button" onClick={() => updateActive((p) => ({ ...p, deliverables: p.deliverables.filter((item) => item.id !== d.id) }))} className="no-print text-slate-500 hover:text-rose-400">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="no-print flex gap-2 pt-2">
                  <input
                    value={newDeliverable}
                    onChange={(e) => setNewDeliverable(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newDeliverable.trim()) {
                        updateActive((p) => ({ ...p, deliverables: [...p.deliverables, { id: safeId('d'), text: newDeliverable.trim(), done: false }] }));
                        setNewDeliverable('');
                      }
                    }}
                    placeholder="Add deliverable item..."
                    className="flex-1 bg-slate-950/80 border border-cyan-500/30 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newDeliverable.trim()) return;
                      updateActive((p) => ({ ...p, deliverables: [...p.deliverables, { id: safeId('d'), text: newDeliverable.trim(), done: false }] }));
                      setNewDeliverable('');
                    }}
                    className="px-4 py-2 rounded-lg text-xs font-mono bg-cyan-500/20 text-cyan-200 border border-cyan-400/40"
                  >
                    Add
                  </button>
                </div>
              </div>

              <div className="no-print flex flex-wrap gap-3">
                <button type="button" onClick={() => setView('chat')} className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 text-sm font-mono">
                  <MessageSquare className="w-4 h-4" /> Clarify Missing Details
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!activeProject.tasks?.length) updateActive((p) => ({ ...p, tasks: generateDefaultPlan(p) }));
                    setView('planner');
                  }}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-purple-500 text-slate-950 font-bold text-sm"
                >
                  <Calendar className="w-4 h-4" /> Create Project Plan <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* CLARIFICATION CHAT */}
          {view === 'chat' && activeProject && (
            <div className="grid lg:grid-cols-3 gap-5">
              <div className="neon-card rounded-2xl p-5 space-y-3">
                <h3 className="font-mono text-sm font-bold text-amber-300">Client Questions</h3>
                <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                  {activeProject.questions.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setActiveQuestionId(q.id)}
                      className={`w-full text-left p-3 rounded-xl border text-xs transition ${
                        activeQuestionId === q.id
                          ? 'bg-cyan-500/15 border-cyan-400 text-white'
                          : q.status === 'answered'
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                          : q.status === 'incomplete'
                          ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                          : 'bg-slate-900/70 border-amber-500/25 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-mono uppercase text-[10px]">{q.status}</span>
                        {q.status === 'answered' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                      </div>
                      <p>{q.text}</p>
                      {q.answer && <p className="mt-1.5 font-mono opacity-90">→ {q.answer}</p>}
                    </button>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-2 neon-card rounded-2xl p-5 flex flex-col h-[540px]">
                <div className="pb-3 mb-3 border-b border-cyan-500/15 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-cyan-400" />
                    <h3 className="font-mono font-bold text-sm text-cyan-200">BriefReady Assistant</h3>
                  </div>
                  <span className="text-[10px] font-mono text-emerald-400">CLARITY: {activeClarityScore}%</span>
                </div>
                <div className="flex-1 overflow-y-auto space-y-3 pr-1 mb-3">
                  {activeProject.chat.map((m) => (
                    <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[85%] rounded-xl px-4 py-2.5 text-xs whitespace-pre-wrap ${m.role === 'user' ? 'bg-cyan-500/20 border border-cyan-400/40 text-cyan-50' : 'bg-slate-900/90 border border-purple-500/30 text-slate-200'}`}>
                        {m.text}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="pt-3 border-t border-cyan-500/15 space-y-2">
                  <p className="text-[11px] font-mono text-slate-400">
                    {activeQuestionId
                      ? `Answering: ${activeProject.questions.find((q) => q.id === activeQuestionId)?.text}`
                      : 'Select a question on the left, or submit to answer the next open question.'}
                  </p>
                  <div className="flex gap-2">
                    <input
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && chatInput.trim()) {
                          const targetId = activeQuestionId || activeProject.questions.find((q) => q.status !== 'answered')?.id;
                          if (targetId) submitAnswer(targetId, chatInput);
                        }
                      }}
                      placeholder="Type the client's answer here..."
                      className="flex-1 bg-slate-950/80 border border-cyan-500/30 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = activeQuestionId || activeProject.questions.find((q) => q.status !== 'answered')?.id;
                        if (targetId && chatInput.trim()) submitAnswer(targetId, chatInput);
                      }}
                      className="px-4 py-2 rounded-lg bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" /> Update
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SMART PROJECT PLANNER */}
          {view === 'planner' && activeProject && (
            <div className="space-y-5">
              <div className="neon-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-mono font-bold text-cyan-200">Smart Project Planner</h3>
                  <p className="text-xs text-slate-400">Timezone-safe proposed dates. Click a date badge to confirm/lock it.</p>
                </div>
                <button type="button" onClick={() => updateActive((p) => ({ ...p, tasks: generateDefaultPlan(p) }))} className="px-3 py-1.5 rounded-lg text-xs font-mono border border-cyan-500/40 bg-cyan-500/10 text-cyan-200">
                  Regenerate Plan
                </button>
              </div>
              <div className="space-y-3">
                {(activeProject.tasks || []).map((t) => (
                  <div key={t.id} className="neon-card rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <input type="checkbox" checked={t.done} onChange={() => updateActive((p) => ({ ...p, tasks: p.tasks.map((item) => (item.id === t.id ? { ...item, done: !item.done } : item)) }))} className="mt-1 accent-cyan-400 w-4 h-4" />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30">{t.milestone}</span>
                          <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${t.priority === 'High' ? 'border-rose-500/40 text-rose-300 bg-rose-500/10' : 'border-amber-500/40 text-amber-300 bg-amber-500/10'}`}>{t.priority}</span>
                        </div>
                        <h4 className={`font-bold text-sm mt-1 ${t.done ? 'line-through text-slate-500' : 'text-white'}`}>{t.title}</h4>
                        <p className="text-xs text-slate-400">{t.desc}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateActive((p) => ({ ...p, tasks: p.tasks.map((item) => (item.id === t.id ? { ...item, confirmed: !item.confirmed } : item)) }))}
                        className={`text-[11px] font-mono px-2.5 py-1 rounded-lg border ${t.confirmed ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300' : 'border-amber-400/40 bg-amber-500/10 text-amber-300'}`}
                      >
                        <Clock className="w-3 h-3 inline mr-1" />
                        {t.deadline} {t.confirmed ? '(Confirmed)' : '(Proposed)'}
                      </button>
                      <button type="button" onClick={() => updateActive((p) => ({ ...p, tasks: p.tasks.filter((item) => item.id !== t.id) }))} className="p-1.5 text-slate-500 hover:text-rose-400">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="neon-card rounded-2xl p-4 grid sm:grid-cols-4 gap-2">
                <input value={newTask.title} onChange={(e) => setNewTask((s) => ({ ...s, title: e.target.value }))} placeholder="New task title" className="sm:col-span-2 bg-slate-950/80 border border-cyan-500/30 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400" />
                <input type="date" value={newTask.deadline} onChange={(e) => setNewTask((s) => ({ ...s, deadline: e.target.value || addDaysISO(7) }))} className="bg-slate-950/80 border border-cyan-500/30 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400" />
                <button
                  type="button"
                  onClick={() => {
                    if (!newTask.title.trim()) return;
                    updateActive((p) => ({
                      ...p,
                      tasks: [...(p.tasks || []), { id: safeId('task'), ...newTask, deadline: newTask.deadline || addDaysISO(7), confirmed: false, done: false }]
                    }));
                    setNewTask({ milestone: 'Phase 3: Development & Build', title: '', desc: '', priority: 'Medium', deadline: addDaysISO(7) });
                  }}
                  className="bg-cyan-400 text-slate-950 font-bold text-xs rounded-lg px-4 py-2"
                >
                  + Add Task
                </button>
              </div>
            </div>
          )}

          {/* CLIENT REVIEW */}
          {view === 'review' && activeProject && (
            <div className="max-w-3xl mx-auto neon-card rounded-2xl p-6 space-y-5">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-purple-300">Client Review Portal</span>
                <h2 className="text-2xl font-bold text-white mt-1">{activeProject.title}</h2>
                <p className="text-xs text-slate-400 mt-1">Simulate client answers. Vague responses are flagged as incomplete rather than confirmed.</p>
              </div>
              <div className="space-y-3">
                {activeProject.questions.map((q) => (
                  <ClientQuestionRow key={q.id} question={q} onSubmit={(ans) => submitAnswer(q.id, ans, 'Client Review Portal')} />
                ))}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="neon-card rounded-2xl p-6 max-w-sm w-full space-y-4">
            <h3 className="text-lg font-bold text-white">Delete Project?</h3>
            <p className="text-xs text-slate-300">This removes the brief, chat history, and tasks from local storage. Consider downloading a JSON backup first.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="px-4 py-2 rounded-lg text-xs border border-slate-600 text-slate-300">Cancel</button>
              <button type="button" onClick={confirmDelete} className="px-4 py-2 rounded-lg text-xs bg-rose-500 text-white font-bold">Delete</button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div role="status" className="no-print fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-slate-950/95 border border-cyan-400/50 text-cyan-200 text-xs font-mono shadow-[0_0_20px_rgba(0,240,255,0.3)]">
          {toast}
        </div>
      )}
    </div>
  );
}

function SectionEditor({ title, color, items, onChange, onAdd, onDelete }) {
  const [draft, setDraft] = useState('');
  const palette = {
    emerald: { text: 'text-emerald-300', border: 'border-emerald-500/25 focus:border-emerald-400', input: 'text-emerald-100' },
    amber: { text: 'text-amber-300', border: 'border-amber-500/25 focus:border-amber-400', input: 'text-amber-100' },
    rose: { text: 'text-rose-300', border: 'border-rose-500/25 focus:border-rose-400', input: 'text-rose-100' },
    purple: { text: 'text-purple-300', border: 'border-purple-500/25 focus:border-purple-400', input: 'text-purple-100' }
  }[color];

  return (
    <div className="neon-card rounded-2xl p-5 space-y-3">
      <h3 className={`font-mono text-sm font-bold ${palette.text}`}>{title}</h3>
      <div className="space-y-2">
        {items.length === 0 ? (
          <p className="text-xs text-slate-400 font-mono">None flagged.</p>
        ) : (
          items.map((item, idx) => (
            <div key={item.id} className="flex items-center gap-2">
              <input
                value={item.text}
                onChange={(e) => onChange(idx, e.target.value)}
                className={`flex-1 bg-slate-950/60 border rounded-lg px-3 py-1.5 text-xs focus:outline-none ${palette.border} ${palette.input}`}
              />
              {item.isNew && (
                <span className="shrink-0 text-[9px] font-mono px-1.5 py-1 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">NEW</span>
              )}
              <button type="button" onClick={() => onDelete(item.id)} className="no-print text-slate-500 hover:text-rose-400" title="Remove item">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))
        )}
      </div>
      <div className="no-print flex gap-2 pt-1">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && draft.trim()) {
              onAdd(draft.trim());
              setDraft('');
            }
          }}
          placeholder="Add item..."
          className="flex-1 bg-slate-950/70 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none focus:border-cyan-400"
        />
        <button
          type="button"
          onClick={() => {
            if (!draft.trim()) return;
            onAdd(draft.trim());
            setDraft('');
          }}
          className="px-2.5 py-1 rounded-lg text-[11px] font-mono border border-cyan-500/30 text-cyan-200 hover:bg-cyan-500/15"
        >
          + Add
        </button>
      </div>
    </div>
  );
}

function ClientQuestionRow({ question, onSubmit }) {
  const [val, setVal] = useState(question.answer || '');
  return (
    <div className="p-4 rounded-xl bg-slate-900/70 border border-cyan-500/20 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-white font-medium">{question.text}</p>
        <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full uppercase ${
          question.status === 'answered'
            ? 'bg-emerald-500/15 text-emerald-300'
            : question.status === 'incomplete'
            ? 'bg-rose-500/15 text-rose-300'
            : 'bg-amber-500/15 text-amber-300'
        }`}>
          {question.status}
        </span>
      </div>
      <div className="flex gap-2">
        <input value={val} onChange={(e) => setVal(e.target.value)} placeholder="Type client response..." className="flex-1 bg-slate-950 border border-cyan-500/30 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400" />
        <button type="button" onClick={() => onSubmit(val)} className="px-3 py-1.5 rounded-lg bg-purple-500 text-white text-xs font-bold hover:bg-purple-400">
          Submit
        </button>
      </div>
    </div>
  );
}
