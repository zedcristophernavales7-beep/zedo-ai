/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import { 
  Sparkles, Menu, X, Shield, Download, Mic, Plus, 
  WifiOff, User, ArrowRight, Terminal, Code2, 
  Send, Lock, Crown, History, MessageSquare, Check, Copy, Trash2, FileText,
  MoreVertical, Pencil, Pin, Share2, Bell, Gem, ExternalLink, Folder,
  Phone, LogOut, ArrowLeft, Search, Paperclip, Settings, Key, Eye, EyeOff
} from 'lucide-react';
import { ZedoLogo } from './components/ZedoLogo';
import notificationIconAsset from './assets/images/notification_icon_1798525554992.jpg';
import { getStoredGeminiApiKey, runZedoClientChat, saveStoredGeminiApiKey } from './services/zedoCore';

type ViewMode = 'splash' | 'offline_gate' | 'login' | 'ai_mode';
type AuthProvider = 'facebook' | 'gmail' | 'instagram' | 'phone';

interface AuthSession {
  provider: AuthProvider;
  identifier: string;
  loggedInAt: number;
}

interface AttachedFileData {
  name: string;
  content: string;
  size?: number;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'zedo';
  text: string;
  timestamp: string;
  attachedFile?: AttachedFileData | null;
  generatedFile?: {
    name: string;
    content: string;
  } | null;
  isGlitch?: boolean;
  schoolPromptPending?: boolean;
  sources?: Array<{ url: string; title?: string }>;
}

interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: number;
  finished: boolean;
  pinned?: boolean;
}

// Copyable Code Block component with one-click copy feedback
function CodeBlock({ node, inline, className, children, ...props }: any) {
  const [copied, setCopied] = useState(false);
  const codeContent = String(children).replace(/\n$/, '');
  const match = /language-(\w+)/.exec(className || '');

  if (!inline) {
    return (
      <div className="relative my-3 bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden font-mono text-xs">
        <div className="flex items-center justify-between px-3 py-1.5 bg-neutral-900 border-b border-neutral-800 text-neutral-400">
          <span>{match ? match[1].toUpperCase() : 'CODE'}</span>
          <button
            onClick={() => {
              navigator.clipboard.writeText(codeContent);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-white text-[11px] transition-colors"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied!' : 'Copy'}</span>
          </button>
        </div>
        <pre className="p-3 overflow-x-auto text-cyan-300">
          <code className={className} {...props}>
            {children}
          </code>
        </pre>
      </div>
    );
  }
  return <code className="bg-neutral-950 px-1.5 py-0.5 rounded text-xs font-mono text-cyan-300" {...props}>{children}</code>;
}

const markdownComponents = {
  strong: ({node, ...props}: any) => <strong className="font-extrabold text-white tracking-wide" {...props} />,
  b: ({node, ...props}: any) => <b className="font-extrabold text-white tracking-wide" {...props} />,
  p: ({node, ...props}: any) => <p className="mb-2 last:mb-0 leading-relaxed" {...props} />,
  ul: ({node, ...props}: any) => <ul className="list-disc pl-5 my-2 space-y-1" {...props} />,
  ol: ({node, ...props}: any) => <ol className="list-decimal pl-5 my-2 space-y-1" {...props} />,
  li: ({node, ...props}: any) => <li className="my-0.5" {...props} />,
  h1: ({node, ...props}: any) => <h1 className="text-lg font-extrabold text-white my-2 tracking-wide" {...props} />,
  h2: ({node, ...props}: any) => <h2 className="text-base font-extrabold text-white my-2 tracking-wide" {...props} />,
  h3: ({node, ...props}: any) => <h3 className="text-sm font-extrabold text-white my-1.5 tracking-wide" {...props} />,
  a: ({node, href, children, ...props}: any) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-cyan-400 hover:text-cyan-300 underline decoration-cyan-400/80 underline-offset-2 font-semibold transition-colors break-words inline-flex items-center gap-1"
      {...props}
    >
      <span>{children}</span>
      <ExternalLink className="w-3 h-3 inline shrink-0 opacity-85" />
    </a>
  ),
  code: CodeBlock,
};

// Elegant Typewriter appearance effect for Zedo AI responses
function TypewriterMessage({ text }: { text: string }) {
  const [displayedText, setDisplayedText] = useState('');

  useEffect(() => {
    let i = 0;
    setDisplayedText('');
    const timer = setInterval(() => {
      if (i < text.length) {
        i = Math.min(i + 2, text.length);
        setDisplayedText(text.slice(0, i));
      } else {
        clearInterval(timer);
      }
    }, 8); // Smooth typing appearance without dropping characters
    return () => clearInterval(timer);
  }, [text]);

  return (
    <ReactMarkdown components={markdownComponents}>
      {displayedText}
    </ReactMarkdown>
  );
}

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>('splash');
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [offlineBlocked, setOfflineBlocked] = useState(false);

  // Chat & History state (persisted automatically to localStorage)
  const [conversations, setConversations] = useState<Conversation[]>(() => {
    try {
      const saved = localStorage.getItem('zedo_conversations');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [currentChatId, setCurrentChatId] = useState<string>(() => {
    try {
      const savedId = localStorage.getItem('zedo_active_chat_id');
      const savedConvsRaw = localStorage.getItem('zedo_conversations');
      const savedConvs: Conversation[] = savedConvsRaw ? JSON.parse(savedConvsRaw) : [];
      if (savedId && savedConvs.some(c => c.id === savedId)) {
        return savedId;
      }
    } catch {
      // ignore storage errors
    }
    return 'chat_' + Date.now();
  });

  const [isOwner, setIsOwner] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('zedo_is_owner');
      return saved !== null ? JSON.parse(saved) : true;
    } catch {
      return true;
    }
  });

  const [authSession, setAuthSession] = useState<AuthSession | null>(() => {
    try {
      const saved = localStorage.getItem('zedo_auth_session');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const isOwnerRef = useRef(isOwner);
  const authSessionRef = useRef(authSession);

  useEffect(() => {
    isOwnerRef.current = isOwner;
  }, [isOwner]);

  useEffect(() => {
    authSessionRef.current = authSession;
  }, [authSession]);

  // Login Screen form state
  const [activeAuthMethod, setActiveAuthMethod] = useState<AuthProvider | null>(null);
  const [authIdentifier, setAuthIdentifier] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [phoneStep, setPhoneStep] = useState<'number' | 'verify'>('number');
  const [phoneCodeInput, setPhoneCodeInput] = useState('');
  const [generatedPhoneCode, setGeneratedPhoneCode] = useState('');

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() => {
    try {
      const savedId = localStorage.getItem('zedo_active_chat_id');
      const savedConvsRaw = localStorage.getItem('zedo_conversations');
      const savedConvs: Conversation[] = savedConvsRaw ? JSON.parse(savedConvsRaw) : [];
      const activeConv = savedId ? savedConvs.find(c => c.id === savedId) : undefined;
      if (activeConv && Array.isArray(activeConv.messages) && activeConv.messages.length > 0) {
        return activeConv.messages;
      }
    } catch {
      // ignore storage errors
    }
    const ownerFlag = (() => {
      try {
        const saved = localStorage.getItem('zedo_is_owner');
        return saved !== null ? JSON.parse(saved) : true;
      } catch {
        return true;
      }
    })();
    return [
      {
        id: '1',
        sender: 'zedo',
        text: ownerFlag
          ? `${getGreeting()} Welcome back, Sir! How may I assist you today, Creator?`
          : `${getGreeting()} How can I assist your supermassive intelligent workflow today?`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    ];
  });

  // UI Drawers & Modals with smooth animation states
  const [historyOpen, setHistoryOpen] = useState(false);
  const [vipModalOpen, setVipModalOpen] = useState(false);
  const [threeDotMenuOpen, setThreeDotMenuOpen] = useState(false);
  const [renameModalOpen, setRenameModalOpen] = useState(false);
  const [newChatTitle, setNewChatTitle] = useState('');
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [geminiApiKey, setGeminiApiKey] = useState<string>(() => getStoredGeminiApiKey());
  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [showApiKeyValue, setShowApiKeyValue] = useState(false);
  const [pendingActionAfterKey, setPendingActionAfterKey] = useState<
    | { type: 'send'; text: string; attachedFile: AttachedFileData | null }
    | { type: 'edit'; msgId: string; text: string; attachedFile: AttachedFileData | null }
    | null
  >(null);

  // Model Selector state ("Zedo Core": Regular Pass vs Premium Pass)
  const [modelSelectorOpen, setModelSelectorOpen] = useState(false);
  const [selectedModel, setSelectedModel] = useState<'regular' | 'premium'>('regular');

  // VIP / Premium state (isOwner declared above for initial greeting)

  const [isPremium, setIsPremium] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('zedo_is_premium');
      return saved !== null ? JSON.parse(saved) : true;
    } catch {
      return true;
    }
  });

  const [installDate, setInstallDate] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('zedo_install_date');
      if (saved) return Number(saved);
      const now = Date.now();
      localStorage.setItem('zedo_install_date', String(now));
      return now;
    } catch {
      return Date.now();
    }
  });

  // Chat Limit state
  const [messageCount, setMessageCount] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('zedo_msg_count');
      return saved ? Number(saved) : 0;
    } catch {
      return 0;
    }
  });

  const [resetTime, setResetTime] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('zedo_reset_time');
      return saved ? Number(saved) : 0;
    } catch {
      return 0;
    }
  });

  const [limitReached, setLimitReached] = useState(false);
  const [resetTimeString, setResetTimeString] = useState('');
  const [limitCountdownText, setLimitCountdownText] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Interactive Type Bar Visual Effects
  const [ambientFrostActive, setAmbientFrostActive] = useState(false);
  const [spidermanActive, setSpidermanActive] = useState(false);
  const [spiderCycleKey, setSpiderCycleKey] = useState(0);
  const spiderTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevSpiderCountRef = useRef(0);

  const [zedo2050Active, setZedo2050Active] = useState(false);
  const [zedoCycleKey, setZedoCycleKey] = useState(0);
  const zedoTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevZedoCountRef = useRef(0);

  const [inputMessage, setInputMessage] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);
  const speechBaseTextRef = useRef('');
  const [deleteConfirmChatId, setDeleteConfirmChatId] = useState<string | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);
  const [historySearchQuery, setHistorySearchQuery] = useState('');
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingMessageText, setEditingMessageText] = useState('');
  const [attachedFile, setAttachedFile] = useState<AttachedFileData | null>(null);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [is18PlusVerified, setIs18PlusVerified] = useState(false);
  const [show18Modal, setShow18Modal] = useState(false);
  const [glitchActive, setGlitchActive] = useState(false);
  const [schoolPendingInput, setSchoolPendingInput] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  function getGreeting() {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) return "Morning, how are things?";
    if (hour >= 12 && hour < 18) return "Afternoon, how are things?";
    return "Evening, how are things?";
  }

  // Request notification permission and set up 1-hour recurring reminder timer
  useEffect(() => {
    if ('Notification' in window) {
      if (Notification.permission === 'default') {
        Notification.requestPermission().catch(err => console.log('Notification permission error:', err));
      }
    }

    const notifInterval = setInterval(() => {
      if ('Notification' in window && Notification.permission === 'granted') {
        try {
          const lastNotif = localStorage.getItem('zedo_last_notif_time');
          const now = Date.now();
          const oneHourMs = 60 * 60 * 1000;

          if (!lastNotif || now - Number(lastNotif) >= oneHourMs) {
            localStorage.setItem('zedo_last_notif_time', String(now));
            const notification = new Notification("Want to Ask Zedo App?", {
              body: "Tap here to start chatting with Zedo AI.",
              icon: notificationIconAsset,
              badge: notificationIconAsset
            });
            notification.onclick = () => {
              window.focus();
              notification.close();
            };
          }
        } catch (e) {
          console.error('Notification dispatch error:', e);
        }
      }
    }, 30000);

    return () => clearInterval(notifInterval);
  }, []);

  // Check 2-year auto unlock for premium
  useEffect(() => {
    const twoYearsMs = 2 * 365 * 24 * 60 * 60 * 1000;
    if (!isPremium && (Date.now() - installDate >= twoYearsMs)) {
      setIsPremium(true);
      localStorage.setItem('zedo_is_premium', 'true');
    }
  }, [installDate, isPremium]);

  // Automatically save active conversation messages & title to localStorage in real time
  useEffect(() => {
    try {
      localStorage.setItem('zedo_active_chat_id', currentChatId);
    } catch (e) {
      console.error(e);
    }

    if (chatMessages.length <= 1) return;

    setConversations(prev => {
      const existing = prev.find(c => c.id === currentChatId);
      const firstUserMsg = chatMessages.find(m => m.sender === 'user')?.text || 'New Conversation';
      const autoTitle = firstUserMsg.length > 32 ? firstUserMsg.substring(0, 32) + '...' : firstUserMsg;
      const updatedConv: Conversation = {
        id: currentChatId,
        title: existing?.title || autoTitle,
        messages: chatMessages,
        updatedAt: existing && existing.messages.length === chatMessages.length ? existing.updatedAt : Date.now(),
        finished: true,
        pinned: existing?.pinned
      };
      return [updatedConv, ...prev.filter(c => c.id !== currentChatId)];
    });
  }, [chatMessages, currentChatId]);

  // Save conversations & limits to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('zedo_conversations', JSON.stringify(conversations));
    } catch (e) {
      console.error(e);
    }
  }, [conversations]);

  useEffect(() => {
    localStorage.setItem('zedo_is_owner', JSON.stringify(isOwner));
    localStorage.setItem('zedo_is_premium', JSON.stringify(isPremium));
    localStorage.setItem('zedo_msg_count', String(messageCount));
    localStorage.setItem('zedo_reset_time', String(resetTime));
  }, [isOwner, isPremium, messageCount, resetTime]);

  // Clean up speech recognition & long-press timers on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore cleanup errors
        }
      }
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  // Every 5 minutes (300,000 ms) ambient frost/sparkle glow effect on the input bar
  useEffect(() => {
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    const interval = setInterval(() => {
      setAmbientFrostActive(true);
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        setAmbientFrostActive(false);
      }, 6500);
    }, 300000);

    return () => {
      clearInterval(interval);
      if (hideTimer) clearTimeout(hideTimer);
      if (spiderTimeoutRef.current) clearTimeout(spiderTimeoutRef.current);
      if (zedoTimeoutRef.current) clearTimeout(zedoTimeoutRef.current);
    };
  }, []);

  // Check limit timer + live ticking countdown + live 2-year VIP clock
  useEffect(() => {
    const formatCountdown = (remainingMs: number) => {
      const clamped = Math.max(0, remainingMs);
      const hrs = Math.floor(clamped / (1000 * 60 * 60));
      const mins = Math.floor((clamped % (1000 * 60 * 60)) / (1000 * 60));
      const secs = Math.floor((clamped % (1000 * 60)) / 1000);
      return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s left`;
    };

    const checkLimit = () => {
      const currentNow = Date.now();
      setNowMs(currentNow);

      const effectivePremium = isPremium || isOwner;
      const maxMsgs = effectivePremium ? 50 : 20;
      const hoursWait = effectivePremium ? 6 : 4;

      if (!isOwner && messageCount >= maxMsgs) {
        if (resetTime === 0) {
          const newResetTime = currentNow + hoursWait * 60 * 60 * 1000;
          setResetTime(newResetTime);
          const dateObj = new Date(newResetTime);
          setResetTimeString(dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true }).toLowerCase());
          setLimitCountdownText(formatCountdown(hoursWait * 60 * 60 * 1000));
          setLimitReached(true);
        } else if (currentNow >= resetTime) {
          setMessageCount(0);
          setResetTime(0);
          setLimitCountdownText('');
          setLimitReached(false);
        } else {
          setLimitReached(true);
          const dateObj = new Date(resetTime);
          setResetTimeString(dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true }).toLowerCase());
          setLimitCountdownText(formatCountdown(resetTime - currentNow));
        }
      } else {
        setLimitReached(false);
        setLimitCountdownText('');
      }
    };

    checkLimit();
    const timer = setInterval(checkLimit, 1000);
    return () => clearInterval(timer);
  }, [messageCount, resetTime, isPremium, isOwner]);

  // Splash screen timer & network check -> Owner or active session goes straight to AI mode; otherwise Login screen
  useEffect(() => {
    const getPostSplashView = (): ViewMode => {
      return isOwnerRef.current || authSessionRef.current ? 'ai_mode' : 'login';
    };

    const handleOnlineStatus = () => {
      const online = navigator.onLine;
      setIsOnline(online);
      if (online && offlineBlocked) {
        setOfflineBlocked(false);
        setViewMode(getPostSplashView());
      }
    };

    window.addEventListener('online', handleOnlineStatus);
    window.addEventListener('offline', handleOnlineStatus);

    let progress = 0;
    const interval = setInterval(() => {
      progress += 1;
      if (progress <= 100) {
        setLoadingProgress(progress);
      }
      if (progress === 100) {
        clearInterval(interval);
        if (!navigator.onLine) {
          setOfflineBlocked(true);
          setViewMode('offline_gate');
        } else {
          setTimeout(() => {
            setViewMode(getPostSplashView());
          }, 400);
        }
      }
    }, 100);

    return () => {
      clearInterval(interval);
      window.removeEventListener('online', handleOnlineStatus);
      window.removeEventListener('offline', handleOnlineStatus);
    };
  }, [offlineBlocked]);

  const completeLogin = (provider: AuthProvider, identifier: string) => {
    const session: AuthSession = {
      provider,
      identifier: identifier.trim(),
      loggedInAt: Date.now()
    };
    setAuthSession(session);
    try {
      localStorage.setItem('zedo_auth_session', JSON.stringify(session));
    } catch {
      // ignore storage errors
    }
    setActiveAuthMethod(null);
    setAuthIdentifier('');
    setPhoneCodeInput('');
    setGeneratedPhoneCode('');
    setPhoneStep('number');
    setAuthError(null);
    setViewMode('ai_mode');
  };

  const handleLogout = () => {
    setAuthSession(null);
    try {
      localStorage.removeItem('zedo_auth_session');
    } catch {
      // ignore storage errors
    }
    setHistoryOpen(false);
    setVipModalOpen(false);
    setThreeDotMenuOpen(false);
    setActiveAuthMethod(null);
    setAuthIdentifier('');
    setPhoneCodeInput('');
    setGeneratedPhoneCode('');
    setPhoneStep('number');
    setAuthError(null);
    setViewMode('login');
  };

  const handleAuthSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (!activeAuthMethod) return;

    const value = authIdentifier.trim();

    if (activeAuthMethod === 'gmail') {
      if (!value || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        setAuthError('Please enter a valid Gmail or email address.');
        return;
      }
      completeLogin('gmail', value);
      return;
    }

    if (activeAuthMethod === 'facebook') {
      if (value.length < 3) {
        setAuthError('Please enter your Facebook email or username.');
        return;
      }
      completeLogin('facebook', value);
      return;
    }

    if (activeAuthMethod === 'instagram') {
      const cleaned = value.replace(/^@/, '');
      if (cleaned.length < 2) {
        setAuthError('Please enter your Instagram username.');
        return;
      }
      completeLogin('instagram', `@${cleaned}`);
      return;
    }

    if (activeAuthMethod === 'phone') {
      if (phoneStep === 'number') {
        const digits = value.replace(/\D/g, '');
        if (digits.length < 7) {
          setAuthError('Please enter a valid phone number.');
          return;
        }
        const code = String(Math.floor(100000 + Math.random() * 900000));
        setGeneratedPhoneCode(code);
        setPhoneCodeInput('');
        setPhoneStep('verify');
        return;
      }

      if (phoneCodeInput.trim() !== generatedPhoneCode) {
        setAuthError('Verification code does not match. Please check and try again.');
        return;
      }
      completeLogin('phone', value);
    }
  };

  const handleNewChat = () => {
    if (chatMessages.length > 1) {
      const firstUserMsg = chatMessages.find(m => m.sender === 'user')?.text || 'New Conversation';
      const autoTitle = firstUserMsg.length > 32 ? firstUserMsg.substring(0, 32) + '...' : firstUserMsg;

      setConversations(prev => {
        const existing = prev.find(c => c.id === currentChatId);
        const newConv: Conversation = {
          id: currentChatId,
          title: existing?.title || autoTitle,
          messages: chatMessages,
          updatedAt: Date.now(),
          finished: true,
          pinned: existing?.pinned
        };
        return [newConv, ...prev.filter(c => c.id !== currentChatId)];
      });
    }

    const newId = 'chat_' + Date.now();
    setCurrentChatId(newId);
    try {
      localStorage.setItem('zedo_active_chat_id', newId);
    } catch {
      // ignore storage errors
    }
    setChatMessages([
      {
        id: '1',
        sender: 'zedo',
        text: isOwner
          ? `${getGreeting()} Welcome back, Sir! How may I assist you today, Creator?`
          : `${getGreeting()} How can I assist your supermassive intelligent workflow today?`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    ]);
    setDeleteConfirmChatId(null);
    setHistoryOpen(false);
  };

  const handleSelectConversation = (conv: Conversation) => {
    if (chatMessages.length > 1 && conv.id !== currentChatId) {
      const firstUserMsg = chatMessages.find(m => m.sender === 'user')?.text || 'Conversation';
      const autoTitle = firstUserMsg.length > 32 ? firstUserMsg.substring(0, 32) + '...' : firstUserMsg;
      setConversations(prev => {
        const existing = prev.find(c => c.id === currentChatId);
        const currentConv: Conversation = {
          id: currentChatId,
          title: existing?.title || autoTitle,
          messages: chatMessages,
          updatedAt: Date.now(),
          finished: true,
          pinned: existing?.pinned
        };
        return [currentConv, ...prev.filter(c => c.id !== currentChatId)];
      });
    }

    setCurrentChatId(conv.id);
    try {
      localStorage.setItem('zedo_active_chat_id', conv.id);
    } catch {
      // ignore storage errors
    }
    setChatMessages(conv.messages);
    setDeleteConfirmChatId(null);
    setHistoryOpen(false);
  };

  const handleDeleteConversationById = (convId: string) => {
    setConversations(prev => {
      const next = prev.filter(c => c.id !== convId);
      try {
        localStorage.setItem('zedo_conversations', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
    setDeleteConfirmChatId(null);

    if (convId === currentChatId) {
      const newId = 'chat_' + Date.now();
      setCurrentChatId(newId);
      try {
        localStorage.setItem('zedo_active_chat_id', newId);
      } catch {
        // ignore storage errors
      }
      setChatMessages([
        {
          id: '1',
          sender: 'zedo',
          text: isOwner
            ? `${getGreeting()} Welcome back, Sir! How may I assist you today, Creator?`
            : `${getGreeting()} How can I assist your supermassive intelligent workflow today?`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    }

    setShareToast('Conversation deleted permanently');
    setTimeout(() => setShareToast(null), 2500);
  };

  const handleInputTextChange = (val: string) => {
    setInputMessage(val);

    // Trigger "Zedo" 2050s Futuristic World Effect (10 Seconds)
    const zedoMatches = (val.match(/zedo/gi) || []).length;
    if (zedoMatches > prevZedoCountRef.current) {
      if (zedoTimeoutRef.current) clearTimeout(zedoTimeoutRef.current);
      if (spiderTimeoutRef.current) clearTimeout(spiderTimeoutRef.current);
      setSpidermanActive(false);
      setZedoCycleKey(k => k + 1);
      setZedo2050Active(true);
      zedoTimeoutRef.current = setTimeout(() => {
        setZedo2050Active(false);
      }, 10000);
    }
    prevZedoCountRef.current = zedoMatches;

    // Trigger "Spiderman" / "Spider-Man" Effect (5 Seconds)
    const spiderMatches = (val.match(/spider-?man/gi) || []).length;
    if (spiderMatches > prevSpiderCountRef.current) {
      if (spiderTimeoutRef.current) clearTimeout(spiderTimeoutRef.current);
      if (zedoTimeoutRef.current) clearTimeout(zedoTimeoutRef.current);
      setZedo2050Active(false);
      setSpiderCycleKey(k => k + 1);
      setSpidermanActive(true);
      spiderTimeoutRef.current = setTimeout(() => {
        setSpidermanActive(false);
      }, 5000);
    }
    prevSpiderCountRef.current = spiderMatches;
  };

  const handleToggleVoiceInput = () => {
    if (limitReached || isGenerating) return;

    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore stop errors
      }
      setIsListening(false);
      return;
    }

    const SpeechRecognitionCtor =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setShareToast('Voice input is not supported in this browser.');
      setTimeout(() => setShareToast(null), 3000);
      return;
    }

    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = navigator.language || 'en-US';
      recognition.interimResults = true;
      recognition.continuous = false;
      speechBaseTextRef.current = inputMessage.trim();

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event: any) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        const cleanedTranscript = transcript.trimStart();
        const nextText = speechBaseTextRef.current
          ? `${speechBaseTextRef.current} ${cleanedTranscript}`
          : cleanedTranscript;
        handleInputTextChange(nextText);
      };

      recognition.onerror = (event: any) => {
        setIsListening(false);
        if (event?.error && event.error !== 'no-speech' && event.error !== 'aborted') {
          setShareToast(
            event.error === 'not-allowed'
              ? 'Microphone permission denied.'
              : 'Could not capture audio. Try again.'
          );
          setTimeout(() => setShareToast(null), 3000);
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.error('Speech recognition error:', err);
      setIsListening(false);
      setShareToast('Unable to start microphone.');
      setTimeout(() => setShareToast(null), 3000);
    }
  };

  const handleRenameChat = () => {
    setThreeDotMenuOpen(false);
    const currentConv = conversations.find(c => c.id === currentChatId);
    const defaultTitle = currentConv ? currentConv.title : 'My Conversation';
    setNewChatTitle(defaultTitle);
    setRenameModalOpen(true);
  };

  const handlePinChat = () => {
    setThreeDotMenuOpen(false);
    if (chatMessages.length <= 1) {
      setShareToast('Send a message first to pin this chat.');
      setTimeout(() => setShareToast(null), 2500);
      return;
    }

    const existingConv = conversations.find(c => c.id === currentChatId);
    const nextPinned = !existingConv?.pinned;

    setConversations(prev => {
      const firstUserMsg = chatMessages.find(m => m.sender === 'user')?.text || 'New Conversation';
      const autoTitle = firstUserMsg.length > 32 ? firstUserMsg.substring(0, 32) + '...' : firstUserMsg;
      const updatedConv: Conversation = existingConv
        ? { ...existingConv, pinned: nextPinned }
        : {
            id: currentChatId,
            title: autoTitle,
            messages: chatMessages,
            updatedAt: Date.now(),
            finished: true,
            pinned: nextPinned
          };
      const nextList = [updatedConv, ...prev.filter(c => c.id !== currentChatId)];
      try {
        localStorage.setItem('zedo_conversations', JSON.stringify(nextList));
      } catch {
        // ignore storage errors
      }
      return nextList;
    });

    setShareToast(nextPinned ? 'Pinned to top of Chat History!' : 'Unpinned from Chat History');
    setTimeout(() => setShareToast(null), 2500);
  };

  const handleShareChat = async () => {
    setThreeDotMenuOpen(false);
    const currentConv = conversations.find(c => c.id === currentChatId);
    const chatTitle = currentConv ? currentConv.title : 'Zedo Conversation';
    const conversationText = chatMessages.map(m => `${m.sender === 'user' ? 'User' : 'Zedo'}: ${m.text}`).join('\n\n');

    if (navigator.share) {
      try {
        await navigator.share({
          title: chatTitle,
          text: conversationText,
          url: window.location.href
        });
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          console.error('Share failed:', err);
        }
      }
    } else {
      try {
        await navigator.clipboard.writeText(`${chatTitle}\n\n${conversationText}\n\n${window.location.href}`);
        setShareToast('Conversation copied to clipboard!');
        setTimeout(() => setShareToast(null), 2500);
      } catch (err) {
        console.error('Clipboard copy failed:', err);
      }
    }
  };

  const handleExportChatToFile = () => {
    setThreeDotMenuOpen(false);
    const currentConv = conversations.find(c => c.id === currentChatId);
    const chatTitle = currentConv ? currentConv.title : 'Zedo Conversation';
    const safeSlug = chatTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'zedo-chat';
    const dateStamp = new Date().toISOString().slice(0, 10);
    const fileName = `${safeSlug}-${dateStamp}.txt`;

    const lines = [
      `ZEDO AI CONVERSATION EXPORT`,
      `Title: ${chatTitle}`,
      `Exported: ${new Date().toLocaleString()}`,
      `${'='.repeat(48)}`,
      '',
      ...chatMessages.flatMap(m => {
        const speaker = m.sender === 'user' ? 'You' : 'Zedo AI';
        const block = [`[${m.timestamp}] ${speaker}:`, m.text];
        if (m.sources && m.sources.length > 0) {
          block.push('Verified Links:');
          m.sources.forEach(s => block.push(`- ${s.title ? `${s.title}: ` : ''}${s.url}`));
        }
        block.push('');
        return block;
      })
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    setShareToast('Saved conversation to Files (.txt)!');
    setTimeout(() => setShareToast(null), 2500);
  };

  const handleDeleteChat = () => {
    setThreeDotMenuOpen(false);
    if (confirm('Delete this conversation?')) {
      handleDeleteConversationById(currentChatId);
    }
  };

  const handleFileUploadChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setPlusMenuOpen(false);
    if (!file) return;

    const allowedExtensions = ['.txt', '.md', '.html', '.css', '.js', '.json', '.csv'];
    const lowerName = file.name.toLowerCase();
    if (!allowedExtensions.some(ext => lowerName.endsWith(ext))) {
      setShareToast('Please select a .txt, .md, .html, .css, .js, .json, or .csv file.');
      setTimeout(() => setShareToast(null), 3000);
      return;
    }

    if (file.size > 512 * 1024) {
      setShareToast('File is too large (max 512 KB).');
      setTimeout(() => setShareToast(null), 3000);
      return;
    }

    try {
      const content = await file.text();
      setAttachedFile({
        name: file.name,
        content,
        size: file.size
      });
      setShareToast(`Attached "${file.name}"`);
      setTimeout(() => setShareToast(null), 2200);
    } catch {
      setShareToast('Unable to read the selected file.');
      setTimeout(() => setShareToast(null), 3000);
    }
  };

  const dispatchZedoReply = async (
    userText: string,
    fileAttachment: AttachedFileData | null = null,
    overrideApiKey?: string
  ) => {
    setIsGenerating(true);
    try {
      let payloadMessage = userText;
      if (schoolPendingInput) {
        payloadMessage = `My answer to "Para saan ito gagamitin?": ${userText}. Original request: ${schoolPendingInput}`;
        setSchoolPendingInput(null);
      }

      const activeKey = (overrideApiKey ?? geminiApiKey).trim();
      const data = await runZedoClientChat({
        message: payloadMessage,
        clientTime: new Date().toLocaleString('en-US', { dateStyle: 'full', timeStyle: 'short' }),
        is18PlusVerified,
        isOwner,
        selectedModel,
        attachedFile: fileAttachment ? { name: fileAttachment.name, content: fileAttachment.content } : null,
        apiKey: activeKey
      });

      if (data.missingApiKey) {
        setApiKeyDraft(activeKey);
        setShowApiKeyValue(false);
        setApiKeyModalOpen(true);
      }
      if (data.glitchPrank) {
        setGlitchActive(true);
        setTimeout(() => setGlitchActive(false), 3500);
      }
      if (data.schoolCheck) {
        setSchoolPendingInput(userText);
      }
      if (data.needs18PlusVerification) {
        setShow18Modal(true);
      }

      const replyText = data.reply || 'Zedo AI processed your request successfully.';

      setChatMessages(prev => [
        ...prev,
        {
          id: Math.random().toString(36).substring(2, 9),
          sender: 'zedo',
          text: replyText,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          generatedFile: data.generatedFile || null,
          isGlitch: !!data.glitchPrank,
          schoolPromptPending: !!data.schoolCheck,
          sources: Array.isArray(data.sources) ? data.sources : []
        }
      ]);
    } catch (err: any) {
      console.error(err);
      setChatMessages(prev => [
        ...prev,
        {
          id: Math.random().toString(36).substring(2, 9),
          sender: 'zedo',
          text: `Error connecting to Zedo core: ${err?.message || 'Unknown error'}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } finally {
      setIsGenerating(false);
    }
  };

  const executeSendChat = async (
    userText: string,
    activeFile: AttachedFileData | null,
    overrideApiKey?: string
  ) => {
    const effectivePremium = isPremium || isOwner;
    const hoursWait = effectivePremium ? 6 : 4;

    if (userText.length > 2000) {
      const waitMs = hoursWait * 60 * 60 * 1000;
      const newResetTime = Date.now() + waitMs;
      setResetTime(newResetTime);
      const dateObj = new Date(newResetTime);
      setResetTimeString(dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true }).toLowerCase());
      setLimitCountdownText(`${String(hoursWait).padStart(2, '0')}h 00m 00s left`);
      setLimitReached(true);
      return;
    }

    if (!isOwner) {
      setMessageCount(prev => prev + 1);
    }

    if (isListening) {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore abort errors
      }
      setIsListening(false);
    }

    setInputMessage('');
    setAttachedFile(null);
    setPlusMenuOpen(false);
    prevSpiderCountRef.current = 0;
    prevZedoCountRef.current = 0;

    const newUserMsg: ChatMessage = {
      id: Math.random().toString(36).substring(2, 9),
      sender: 'user',
      text: userText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      attachedFile: activeFile
    };

    setChatMessages(prev => [...prev, newUserMsg]);
    await dispatchZedoReply(userText, activeFile, overrideApiKey);
  };

  const executeSaveEditedMessage = async (
    msgId: string,
    nextText: string,
    overrideApiKey?: string
  ) => {
    const idx = chatMessages.findIndex(m => m.id === msgId);
    if (idx === -1) return;

    const targetMsg = chatMessages[idx];
    const effectivePremium = isPremium || isOwner;
    const hoursWait = effectivePremium ? 6 : 4;

    if (nextText.length > 2000) {
      const waitMs = hoursWait * 60 * 60 * 1000;
      const newResetTime = Date.now() + waitMs;
      setResetTime(newResetTime);
      const dateObj = new Date(newResetTime);
      setResetTimeString(dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true }).toLowerCase());
      setLimitCountdownText(`${String(hoursWait).padStart(2, '0')}h 00m 00s left`);
      setLimitReached(true);
      return;
    }

    if (!isOwner) {
      setMessageCount(prev => prev + 1);
    }

    const updatedUserMsg: ChatMessage = {
      ...targetMsg,
      text: nextText || `Please read, summarize, and analyze "${targetMsg.attachedFile?.name}".`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    const truncatedHistory = [...chatMessages.slice(0, idx), updatedUserMsg];
    setChatMessages(truncatedHistory);
    setEditingMessageId(null);
    setEditingMessageText('');

    await dispatchZedoReply(updatedUserMsg.text, updatedUserMsg.attachedFile || null, overrideApiKey);
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!inputMessage.trim() && !attachedFile) || isGenerating || limitReached) return;

    const activeFile = attachedFile;
    const userText = inputMessage.trim() || (activeFile ? `Please read, summarize, and analyze "${activeFile.name}".` : '');

    if (!geminiApiKey.trim()) {
      setPendingActionAfterKey({ type: 'send', text: userText, attachedFile: activeFile });
      setApiKeyDraft('');
      setShowApiKeyValue(false);
      setApiKeyModalOpen(true);
      setShareToast('Paste your free Gemini API key to start chatting.');
      setTimeout(() => setShareToast(null), 3000);
      return;
    }

    await executeSendChat(userText, activeFile);
  };

  const handleSaveEditedMessage = async (msgId: string) => {
    if (isGenerating || limitReached) return;
    const idx = chatMessages.findIndex(m => m.id === msgId);
    if (idx === -1) return;

    const targetMsg = chatMessages[idx];
    const nextText = editingMessageText.trim();
    if (!nextText && !targetMsg.attachedFile) return;

    if (!geminiApiKey.trim()) {
      setPendingActionAfterKey({
        type: 'edit',
        msgId,
        text: nextText || `Please read, summarize, and analyze "${targetMsg.attachedFile?.name}".`,
        attachedFile: targetMsg.attachedFile || null
      });
      setApiKeyDraft('');
      setShowApiKeyValue(false);
      setApiKeyModalOpen(true);
      setShareToast('Paste your free Gemini API key to resend.');
      setTimeout(() => setShareToast(null), 3000);
      return;
    }

    await executeSaveEditedMessage(msgId, nextText);
  };

  const handleSaveApiKeyModal = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = apiKeyDraft.trim();
    saveStoredGeminiApiKey(trimmed);
    setGeminiApiKey(trimmed);

    if (!trimmed) {
      setPendingActionAfterKey(null);
      setApiKeyModalOpen(false);
      setShareToast('API key removed from this browser.');
      setTimeout(() => setShareToast(null), 2500);
      return;
    }

    setApiKeyModalOpen(false);
    setShareToast('Gemini API key saved!');
    setTimeout(() => setShareToast(null), 2500);

    const queued = pendingActionAfterKey;
    setPendingActionAfterKey(null);
    if (queued?.type === 'send') {
      await executeSendChat(queued.text, queued.attachedFile, trimmed);
    } else if (queued?.type === 'edit') {
      await executeSaveEditedMessage(queued.msgId, queued.text, trimmed);
    }
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, isGenerating]);

  if (viewMode === 'splash' || viewMode === 'offline_gate') {
    return (
      <div className="fixed inset-0 bg-[#121212] flex flex-col items-center justify-center p-6 text-white z-50 select-none animate-fadeIn">
        <div className="flex flex-col items-center max-w-sm w-full text-center">
          <ZedoLogo
            sizeClass="w-24 h-24"
            roundedClass="rounded-2xl"
            className="mb-6 transform hover:scale-105 transition-transform duration-500"
          />

          <h1 className="text-2xl font-light tracking-wider mb-2 font-serif">Welcome to Zedo!</h1>
          <p className="text-xs text-neutral-400 mb-8 tracking-widest uppercase">Supermassive Intelligent Ecosystem</p>

          {viewMode === 'offline_gate' ? (
            <div className="bg-red-950/40 border border-red-800/60 p-4 rounded-xl mb-6 flex items-center gap-3 text-red-300 text-sm animate-bounce">
              <WifiOff className="w-5 h-5 shrink-0" />
              <span>You are offline please wait for Internet Connection.</span>
            </div>
          ) : (
            <div className="w-full space-y-3">
              <div className="w-full bg-neutral-800 h-1.5 rounded-full overflow-hidden">
                <div 
                  className="bg-white h-full transition-all duration-100 ease-linear rounded-full"
                  style={{ width: `${loadingProgress}%` }}
                />
              </div>
              <div className="flex justify-between text-xs text-neutral-400 font-mono tracking-wider">
                <span>Loading Zedo Core</span>
                <span>{loadingProgress}/100</span>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (viewMode === 'login') {
    const floatingParticles = [
      { left: '8%', top: '76%', size: 'w-1.5 h-1.5', color: 'bg-cyan-300', delay: '0s' },
      { left: '16%', top: '62%', size: 'w-2 h-2', color: 'bg-blue-400', delay: '1.1s' },
      { left: '24%', top: '84%', size: 'w-1 h-1', color: 'bg-fuchsia-400', delay: '2.3s' },
      { left: '34%', top: '70%', size: 'w-1.5 h-1.5', color: 'bg-cyan-400', delay: '0.6s' },
      { left: '46%', top: '86%', size: 'w-2 h-2', color: 'bg-sky-300', delay: '1.8s' },
      { left: '58%', top: '74%', size: 'w-1 h-1', color: 'bg-violet-400', delay: '3.1s' },
      { left: '68%', top: '82%', size: 'w-2 h-2', color: 'bg-cyan-300', delay: '0.9s' },
      { left: '78%', top: '66%', size: 'w-1.5 h-1.5', color: 'bg-blue-300', delay: '2.6s' },
      { left: '88%', top: '79%', size: 'w-1.5 h-1.5', color: 'bg-pink-400', delay: '1.4s' },
      { left: '92%', top: '58%', size: 'w-1 h-1', color: 'bg-cyan-200', delay: '3.6s' },
    ];

    const providerMeta: Record<AuthProvider, { label: string; placeholder: string; inputType: string }> = {
      facebook: {
        label: 'Continue with Facebook',
        placeholder: 'Facebook email or username',
        inputType: 'text'
      },
      gmail: {
        label: 'Continue with Gmail',
        placeholder: 'Enter your Gmail (e.g. name@gmail.com)',
        inputType: 'email'
      },
      instagram: {
        label: 'Continue with Instagram',
        placeholder: 'Instagram username (e.g. @username)',
        inputType: 'text'
      },
      phone: {
        label: 'Continue with Phone Number',
        placeholder: 'Phone number (e.g. +63 912 345 6789)',
        inputType: 'tel'
      }
    };

    return (
      <div className="fixed inset-0 bg-[#07090f] text-white flex items-center justify-center p-5 overflow-hidden select-none z-50 animate-fadeIn">
        {/* Epic Animated Zedo Logo Background Effects */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {/* Deep Cyber Grid */}
          <div
            className="absolute inset-0 opacity-25"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(34,211,238,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(59,130,246,0.12) 1px, transparent 1px)',
              backgroundSize: '36px 36px'
            }}
          />

          {/* Ambient Neon-Cyan & Rainbow Radial Aura */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] rounded-full bg-[radial-gradient(circle,rgba(34,211,238,0.22)_0%,rgba(99,102,241,0.14)_40%,transparent_72%)] blur-2xl animate-login-aura" />

          {/* Glowing Orbital Rings & Background Zedo Logo Echo */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center">
            <div className="w-[380px] h-[380px] sm:w-[440px] sm:h-[440px] rounded-full border border-cyan-400/20 animate-login-orbit flex items-start justify-center">
              <div className="w-2.5 h-2.5 -mt-1.5 rounded-full bg-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.95)]" />
            </div>
            <div className="absolute w-[300px] h-[300px] sm:w-[350px] sm:h-[350px] rounded-full border border-fuchsia-500/20 animate-login-orbit-reverse flex items-end justify-center">
              <div className="w-2 h-2 -mb-1 rounded-full bg-fuchsia-400 shadow-[0_0_14px_rgba(232,121,249,0.95)]" />
            </div>
            <div className="absolute opacity-15 scale-[2.6] blur-[1px] animate-login-aura">
              <ZedoLogo sizeClass="w-28 h-28" roundedClass="rounded-3xl" showLockGlow />
            </div>
          </div>

          {/* Floating Energy Particles */}
          {floatingParticles.map((p, idx) => (
            <span
              key={idx}
              className={`absolute rounded-full ${p.size} ${p.color} shadow-[0_0_12px_currentColor] animate-login-float`}
              style={{ left: p.left, top: p.top, animationDelay: p.delay }}
            />
          ))}

          {/* Subtle Cyber Light Waves */}
          <div className="absolute bottom-0 left-0 right-0 h-32 overflow-hidden opacity-75">
            <svg className="w-[200%] h-full animate-zedo-wave-slow" viewBox="0 0 800 120" preserveAspectRatio="none" fill="none">
              <path
                d="M0 60 Q 50 20 100 60 T 200 60 T 300 60 T 400 60 T 500 60 T 600 60 T 700 60 T 800 60 V 120 H 0 Z"
                fill="rgba(34, 211, 238, 0.08)"
              />
              <path
                d="M0 60 Q 50 20 100 60 T 200 60 T 300 60 T 400 60 T 500 60 T 600 60 T 700 60 T 800 60"
                stroke="#22d3ee"
                strokeOpacity="0.55"
                strokeWidth="1.5"
              />
            </svg>
            <svg className="w-[200%] h-full -mt-32 animate-zedo-wave-fast" viewBox="0 0 800 120" preserveAspectRatio="none" fill="none">
              <path
                d="M0 78 Q 40 46 80 78 T 160 78 T 240 78 T 320 78 T 400 78 T 480 78 T 560 78 T 640 78 T 720 78 T 800 78"
                stroke="#a855f7"
                strokeOpacity="0.45"
                strokeWidth="1.2"
              />
            </svg>
          </div>
        </div>

        {/* Minimalist Centered Login / Sign-In Card */}
        <div className="relative z-10 w-full max-w-sm rounded-3xl bg-neutral-950/85 backdrop-blur-2xl p-7 shadow-[0_0_50px_rgba(34,211,238,0.2)] border border-transparent">
          <div className="pointer-events-none absolute -inset-px rounded-3xl zedo-rainbow-rim opacity-85" />
          <div className="pointer-events-none absolute inset-0 rounded-3xl overflow-hidden">
            <div className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/[0.06] to-transparent animate-glossy-sheen" />
          </div>

          <div className="relative z-10 flex flex-col items-center text-center mb-7">
            {/* Zedo Emblem with Pulsing Neon-Cyan & Rainbow Halo */}
            <div className="relative mb-4">
              <div className="absolute -inset-2 rounded-3xl bg-gradient-to-tr from-cyan-400/50 via-blue-500/40 to-fuchsia-500/50 blur-md animate-pulse" />
              <div className="relative p-1 rounded-2xl bg-neutral-950 border border-cyan-400/60 shadow-[0_0_24px_rgba(34,211,238,0.45)]">
                <ZedoLogo sizeClass="w-16 h-16" roundedClass="rounded-xl" showLockGlow />
              </div>
            </div>
            <h1 className="text-xl font-serif tracking-widest text-white">ZEDO</h1>
            <p className="text-xs text-neutral-400 mt-1">Sign in to continue</p>
          </div>

          {/* Strictly 4 Login Options Only — or Active Provider Input Step */}
          <div className="relative z-10">
            {activeAuthMethod === null ? (
              <div className="space-y-3">
                {/* 1. Continue with Facebook */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveAuthMethod('facebook');
                    setAuthIdentifier('');
                    setAuthError(null);
                  }}
                  className="w-full flex items-center justify-center gap-3 py-3.5 px-4 rounded-2xl bg-neutral-900/95 hover:bg-neutral-800 border border-neutral-800 hover:border-[#1877F2]/60 text-sm font-medium text-white transition-all active:scale-95 shadow-lg"
                >
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="#1877F2">
                    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                  </svg>
                  <span>Continue with Facebook</span>
                </button>

                {/* 2. Continue with Gmail */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveAuthMethod('gmail');
                    setAuthIdentifier('');
                    setAuthError(null);
                  }}
                  className="w-full flex items-center justify-center gap-3 py-3.5 px-4 rounded-2xl bg-neutral-900/95 hover:bg-neutral-800 border border-neutral-800 hover:border-cyan-400/50 text-sm font-medium text-white transition-all active:scale-95 shadow-lg"
                >
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                    <path fill="#EA4335" d="M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.273H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.91 1.528-1.145C21.69 2.28 24 3.434 24 5.457z" />
                  </svg>
                  <span>Continue with Gmail</span>
                </button>

                {/* 3. Continue with Instagram */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveAuthMethod('instagram');
                    setAuthIdentifier('');
                    setAuthError(null);
                  }}
                  className="w-full flex items-center justify-center gap-3 py-3.5 px-4 rounded-2xl bg-neutral-900/95 hover:bg-neutral-800 border border-neutral-800 hover:border-pink-500/60 text-sm font-medium text-white transition-all active:scale-95 shadow-lg"
                >
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none">
                    <defs>
                      <linearGradient id="igGrad" x1="0" y1="24" x2="24" y2="0" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#feda75" />
                        <stop offset="30%" stopColor="#fa7e1e" />
                        <stop offset="60%" stopColor="#d62976" />
                        <stop offset="100%" stopColor="#4f5bd5" />
                      </linearGradient>
                    </defs>
                    <rect x="2" y="2" width="20" height="20" rx="5.5" stroke="url(#igGrad)" strokeWidth="2" />
                    <circle cx="12" cy="12" r="4.2" stroke="url(#igGrad)" strokeWidth="2" />
                    <circle cx="17.5" cy="6.5" r="1.2" fill="url(#igGrad)" />
                  </svg>
                  <span>Continue with Instagram</span>
                </button>

                {/* 4. Continue with Phone Number */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveAuthMethod('phone');
                    setAuthIdentifier('');
                    setPhoneStep('number');
                    setPhoneCodeInput('');
                    setGeneratedPhoneCode('');
                    setAuthError(null);
                  }}
                  className="w-full flex items-center justify-center gap-3 py-3.5 px-4 rounded-2xl bg-neutral-900/95 hover:bg-neutral-800 border border-neutral-800 hover:border-emerald-400/60 text-sm font-medium text-white transition-all active:scale-95 shadow-lg"
                >
                  <Phone className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Continue with Phone Number</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleAuthSubmit} className="space-y-4 animate-fadeIn">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveAuthMethod(null);
                      setAuthError(null);
                      setPhoneStep('number');
                      setPhoneCodeInput('');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs text-neutral-400 hover:text-white transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back</span>
                  </button>
                  <span className="text-[11px] font-mono text-cyan-300">
                    {providerMeta[activeAuthMethod].label}
                  </span>
                </div>

                {activeAuthMethod === 'phone' && phoneStep === 'verify' ? (
                  <div className="space-y-3">
                    <div className="p-3 rounded-2xl bg-neutral-900/90 border border-cyan-500/30 text-xs text-neutral-300">
                      <div>Enter the 6-digit verification code for <span className="text-white font-semibold">{authIdentifier}</span></div>
                      <div className="mt-1.5 font-mono text-cyan-300">
                        Verification code: <strong className="tracking-widest">{generatedPhoneCode}</strong>
                      </div>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={phoneCodeInput}
                      onChange={e => setPhoneCodeInput(e.target.value)}
                      placeholder="Enter 6-digit code"
                      autoFocus
                      className="w-full bg-neutral-900 border border-neutral-800 focus:border-cyan-400 rounded-2xl px-4 py-3 text-sm text-white placeholder-neutral-500 focus:outline-none tracking-widest text-center font-mono"
                    />
                  </div>
                ) : (
                  <input
                    type={providerMeta[activeAuthMethod].inputType}
                    value={authIdentifier}
                    onChange={e => setAuthIdentifier(e.target.value)}
                    placeholder={providerMeta[activeAuthMethod].placeholder}
                    autoFocus
                    className="w-full bg-neutral-900 border border-neutral-800 focus:border-cyan-400 rounded-2xl px-4 py-3 text-sm text-white placeholder-neutral-500 focus:outline-none"
                  />
                )}

                {authError && (
                  <div className="text-xs text-red-400 text-center font-medium">
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-3.5 rounded-2xl bg-white text-black font-semibold text-sm hover:bg-neutral-200 transition-all active:scale-95 flex items-center justify-center gap-2 shadow-lg"
                >
                  <span>
                    {activeAuthMethod === 'phone'
                      ? phoneStep === 'number'
                        ? 'Send Verification Code'
                        : 'Verify & Sign In'
                      : 'Continue'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  const effectivePremium = isPremium || isOwner;
  const maxMsgs = effectivePremium ? 50 : 20;

  return (
    <div className={`min-h-screen bg-[#121212] text-white flex flex-col font-sans transition-all duration-300 ${glitchActive ? 'filter invert brightness-50 skew-x-1 animate-pulse' : ''}`}>
      
      {/* AI MODE DIRECT SCREEN */}
      <div className="flex-1 flex flex-col max-w-md mx-auto w-full h-screen bg-[#121212] relative overflow-hidden animate-fadeIn">
        
        {/* Sticky / Fixed Top Header Bar */}
        <div className="fixed top-0 left-0 right-0 z-30 max-w-md mx-auto flex items-center justify-between p-4 bg-[#121212]/90 backdrop-blur-md border-b border-neutral-800/80">
          <div className="flex items-center gap-2">
            <button 
              onClick={() => setHistoryOpen(true)}
              className="w-9 h-9 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center hover:bg-neutral-800 transition-all active:scale-95"
            >
              <Menu className="w-4 h-4 text-neutral-300" />
            </button>
            {/* VIP Premium Crown Icon */}
            {effectivePremium && (
              <div 
                onClick={() => setVipModalOpen(true)}
                className="w-8 h-8 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center cursor-pointer hover:bg-amber-500/20 transition-all active:scale-95"
                title="VIP Premium Active"
              >
                <Crown className="w-4 h-4 text-amber-400" />
              </div>
            )}
            {/* Exclusive Owner Badge Icon (Strictly visible only to Owner) */}
            {isOwner && (
              <div 
                onClick={() => setVipModalOpen(true)}
                className="w-8 h-8 rounded-full bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center cursor-pointer hover:bg-cyan-500/25 transition-all active:scale-95 shadow-[0_0_12px_rgba(34,211,238,0.25)]"
                title="Verified Owner"
              >
                <Gem className="w-4 h-4 text-cyan-300" />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <ZedoLogo sizeClass="w-6 h-6" roundedClass="rounded-md" />
            <div className="text-xs font-serif tracking-widest text-neutral-300">ZEDO</div>
          </div>

          <div className="flex items-center gap-2 relative">
            <button
              onClick={handleNewChat}
              title="New Chat"
              className="h-9 px-2.5 rounded-full bg-neutral-900 border border-neutral-800 flex items-center gap-1 text-xs font-medium text-neutral-300 hover:bg-neutral-800 hover:text-white transition-all active:scale-95"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">New</span>
            </button>
            <button
              onClick={() => {
                setThreeDotMenuOpen(false);
                setApiKeyDraft(geminiApiKey);
                setShowApiKeyValue(false);
                setApiKeyModalOpen(true);
              }}
              title="API Key Settings"
              aria-label="API Key Settings"
              className="relative w-9 h-9 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center hover:bg-neutral-800 transition-all active:scale-95"
            >
              <Settings className={`w-4 h-4 ${geminiApiKey.trim() ? 'text-cyan-300' : 'text-amber-300'}`} />
              <span
                className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${
                  geminiApiKey.trim() ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                }`}
              />
            </button>
            <button 
              onClick={() => setThreeDotMenuOpen(!threeDotMenuOpen)}
              className="w-9 h-9 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center hover:bg-neutral-800 transition-all active:scale-95"
            >
              <MoreVertical className="w-4 h-4 text-neutral-400" />
            </button>

            {/* Top-Right Three-Dot Dropdown Menu with Smooth Scale/Fade Animation */}
            {threeDotMenuOpen && (
              <div className="absolute right-0 top-11 w-48 bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl py-2 z-40 transform origin-top-right transition-all duration-200 ease-out animate-fadeIn">
                <button
                  onClick={handleRenameChat}
                  className="w-full text-left px-4 py-2.5 text-xs text-neutral-200 hover:bg-neutral-800 flex items-center gap-3 transition-colors"
                >
                  <Pencil className="w-4 h-4 text-[#3b82f6]" />
                  <span>Rename</span>
                </button>
                <button
                  onClick={handlePinChat}
                  className="w-full text-left px-4 py-2.5 text-xs text-neutral-200 hover:bg-neutral-800 flex items-center gap-3 transition-colors"
                >
                  <Pin className={`w-4 h-4 text-amber-400 ${conversations.find(c => c.id === currentChatId)?.pinned ? 'fill-amber-400' : ''}`} />
                  <span>{conversations.find(c => c.id === currentChatId)?.pinned ? 'Unpin' : 'Pin'}</span>
                </button>
                <button
                  onClick={handleShareChat}
                  className="w-full text-left px-4 py-2.5 text-xs text-neutral-200 hover:bg-neutral-800 flex items-center gap-3 transition-colors"
                >
                  <Share2 className="w-4 h-4 text-emerald-400" />
                  <span>Share</span>
                </button>
                <button
                  onClick={handleExportChatToFile}
                  className="w-full text-left px-4 py-2.5 text-xs text-neutral-200 hover:bg-neutral-800 flex items-center gap-3 transition-colors"
                >
                  <FileText className="w-4 h-4 text-cyan-400" />
                  <span>Export to File (.txt)</span>
                </button>
                <hr className="border-neutral-800 my-1" />
                <button
                  onClick={handleDeleteChat}
                  className="w-full text-left px-4 py-2.5 text-xs text-red-400 hover:bg-neutral-800 flex items-center gap-3 transition-colors"
                >
                  <Trash2 className="w-4 h-4 text-red-400" />
                  <span>Delete</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Share Toast Feedback */}
        {shareToast && (
          <div className="fixed top-20 left-1/2 transform -translate-x-1/2 z-50 bg-neutral-900 border border-neutral-700 px-4 py-2 rounded-xl text-xs font-mono shadow-2xl text-white animate-fadeIn">
            {shareToast}
          </div>
        )}

        {/* Chat Messages Area (with pt-20 for sticky header clearance) */}
        <div className="flex-1 overflow-y-auto p-4 pt-20 space-y-4 pb-44">
          {chatMessages.length <= 1 && (
            <div className="flex flex-col items-center justify-center py-10 text-center animate-fadeIn">
              <ZedoLogo
                sizeClass="w-20 h-20"
                roundedClass="rounded-2xl"
                className="mb-4 transform hover:scale-105 transition-transform duration-500"
              />
              <h2 className="text-xl font-serif text-white mb-1">{getGreeting()}</h2>
              <p className="text-xs text-neutral-400 max-w-xs">Ask anything, request code scripts (Roblox Lua, Python, HTML/JS), or explore documents.</p>
            </div>
          )}

          {chatMessages.map((msg) => {
            const isEditing = editingMessageId === msg.id;
            return (
              <div key={msg.id} className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'} animate-fadeIn transform translate-y-0 transition-transform duration-300 group`}>
                <div className={`max-w-[85%] rounded-2xl p-4 text-sm ${msg.sender === 'user' ? 'bg-neutral-800 text-white rounded-br-sm' : msg.isGlitch ? 'bg-red-950/80 border border-red-800 text-red-200 font-mono' : 'bg-neutral-900 border border-neutral-800 text-neutral-200 rounded-bl-sm'}`}>
                  {msg.sender === 'user' ? (
                    isEditing ? (
                      <div className="space-y-2.5 min-w-[210px]">
                        <textarea
                          value={editingMessageText}
                          onChange={e => setEditingMessageText(e.target.value)}
                          rows={3}
                          autoFocus
                          onKeyDown={e => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              handleSaveEditedMessage(msg.id);
                            }
                          }}
                          className="w-full bg-neutral-950 border border-cyan-500/50 rounded-xl px-3 py-2 text-xs text-white focus:outline-none resize-none"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMessageId(null);
                              setEditingMessageText('');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-neutral-900 text-neutral-300 hover:text-white text-[11px] font-medium transition-colors"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditedMessage(msg.id)}
                            disabled={isGenerating || limitReached || (!editingMessageText.trim() && !msg.attachedFile)}
                            className="px-3 py-1 rounded-lg bg-white text-black hover:bg-neutral-200 text-[11px] font-semibold transition-colors disabled:opacity-40"
                          >
                            Save & Resend
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {msg.attachedFile && (
                          <div className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-neutral-900/90 border border-cyan-500/30 text-xs font-mono text-cyan-300">
                            <Paperclip className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate max-w-[190px]">{msg.attachedFile.name}</span>
                          </div>
                        )}
                        <div className="whitespace-pre-wrap leading-relaxed">{msg.text}</div>
                      </div>
                    )
                  ) : (
                    <div className="leading-relaxed">
                      <TypewriterMessage text={msg.text} />
                    </div>
                  )}

                  {msg.generatedFile && (
                    <div className="mt-3 pt-3 border-t border-neutral-800 flex items-center justify-between bg-neutral-950 p-3 rounded-xl animate-fadeIn">
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-[#3b82f6]" />
                        <span className="text-xs font-mono">{msg.generatedFile.name}</span>
                      </div>
                      <button 
                        onClick={() => {
                          const blob = new Blob([msg.generatedFile!.content], { type: 'text/plain' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = msg.generatedFile!.name;
                          a.click();
                        }}
                        className="bg-white text-black text-xs px-3 py-1.5 rounded-lg font-medium hover:bg-neutral-200 transition-colors flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    </div>
                  )}

                  {msg.sources && msg.sources.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-neutral-800/80 animate-fadeIn">
                      <div className="text-[10px] uppercase tracking-wider text-neutral-400 font-mono mb-1.5">
                        Verified Links
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.sources.map((src, sIdx) => {
                          let label = src.title;
                          if (!label) {
                            try {
                              label = new URL(src.url).hostname.replace(/^www\./, '');
                            } catch {
                              label = src.url;
                            }
                          }
                          return (
                            <a
                              key={`${src.url}-${sIdx}`}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-neutral-950 border border-cyan-500/30 hover:border-cyan-400 text-cyan-400 hover:text-cyan-300 text-xs font-medium underline decoration-cyan-400/60 underline-offset-2 transition-colors max-w-full"
                            >
                              <span className="truncate max-w-[180px]">{label}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {msg.schoolPromptPending && (
                    <div className="mt-2 text-xs text-amber-400 font-mono animate-fadeIn">
                      * Awaiting your reply to: "Para saan ito gagamitin?" to ensure study integrity.
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5 mt-1 px-1">
                  {msg.sender === 'user' && !isEditing && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMessageId(msg.id);
                        setEditingMessageText(msg.text);
                      }}
                      disabled={isGenerating || limitReached}
                      title="Edit & Resend message"
                      className="p-1 rounded-md text-neutral-500 hover:text-cyan-400 hover:bg-neutral-900 transition-colors disabled:opacity-30"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  )}
                  <span className="text-[10px] text-neutral-500 font-mono">{msg.timestamp}</span>
                </div>
              </div>
            );
          })}
          {isGenerating && (
            <div className="flex flex-col items-start animate-fadeIn">
              <div className="inline-flex items-center gap-2.5 px-4 py-3 rounded-2xl rounded-bl-sm bg-neutral-900 border border-neutral-800 shadow-[0_0_16px_rgba(34,211,238,0.12)] animate-pulse">
                <div className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
                <span className="text-xs font-mono text-neutral-300 tracking-wide">Zedo is thinking...</span>
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Bottom Floating Input Card, "Zedo Core" Model Selector, & Limit UI Display */}
        <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-[#121212] via-[#121212]/95 to-transparent">
          
          {/* Limit UI Display */}
          {!isOwner && (
            <div className="mb-2 px-3 py-1.5 bg-neutral-900/80 border border-neutral-800 rounded-xl flex items-center justify-between text-xs animate-fadeIn">
              <div>
                <span className="font-extrabold text-white tracking-wide">Limit Chat</span>
                <span className="text-neutral-400 ml-2">({messageCount}/{maxMsgs} msgs)</span>
              </div>
              {limitReached ? (
                <div className="flex flex-col items-end text-right">
                  <span className="text-red-400 font-mono uppercase font-bold text-[11px]">
                    RESET IN {resetTimeString || '00:00am'}
                  </span>
                  {limitCountdownText && (
                    <span className="text-red-300/90 font-mono text-[10px]">
                      ({limitCountdownText})
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-neutral-400 font-mono text-[11px]">
                  Active ({effectivePremium ? 'VIP 6h' : 'Standard 4h'})
                </span>
              )}
            </div>
          )}

          <form
            onSubmit={handleSendChat}
            className={`bg-neutral-900/95 border rounded-3xl p-3 shadow-2xl transition-all duration-700 mb-2 relative overflow-visible ${
              zedo2050Active
                ? 'border-cyan-400/90 animate-zedo-2050-pulse'
                : spidermanActive
                ? 'border-red-500/80 animate-spider-pulse'
                : ambientFrostActive
                ? 'border-cyan-400/75 animate-frost-glow'
                : 'border-transparent'
            }`}
          >
            {/* Continuous Glossy Rainbow Shimmer Border & Light Sheen (Endless Loop) */}
            <div
              className={`pointer-events-none absolute -inset-px rounded-3xl shadow-[0_0_20px_rgba(34,211,238,0.12)] transition-opacity duration-500 z-0 zedo-rainbow-rim ${
                zedo2050Active || spidermanActive || ambientFrostActive ? 'opacity-50' : 'opacity-90'
              }`}
            />
            <div className="pointer-events-none absolute inset-0 rounded-3xl overflow-hidden z-0">
              <div className="absolute inset-0 bg-gradient-to-b from-white/[0.045] via-transparent to-black/20" />
              <div className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/[0.09] to-transparent animate-glossy-sheen" />
              <div className="absolute -inset-x-6 bottom-0 h-px bg-gradient-to-r from-transparent via-cyan-300/30 to-transparent" />
            </div>

            {/* Every 5 Minutes Ambient Frost & Sparkle Overlay */}
            <div
              className={`pointer-events-none absolute inset-0 rounded-3xl overflow-hidden transition-opacity duration-1000 ${
                ambientFrostActive && !spidermanActive && !zedo2050Active ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/10 via-sky-400/15 to-blue-500/10" />
              <span className="absolute left-[10%] bottom-3 text-[11px] text-cyan-200 animate-frost-particle" style={{ animationDelay: '0s' }}>✦</span>
              <span className="absolute left-[26%] bottom-2 text-[10px] text-sky-300 animate-frost-particle" style={{ animationDelay: '0.5s' }}>❄</span>
              <span className="absolute left-[44%] bottom-4 text-[12px] text-cyan-100 animate-frost-particle" style={{ animationDelay: '1.0s' }}>✦</span>
              <span className="absolute left-[62%] bottom-2 text-[10px] text-blue-200 animate-frost-particle" style={{ animationDelay: '1.4s' }}>❄</span>
              <span className="absolute left-[78%] bottom-3 text-[11px] text-cyan-300 animate-frost-particle" style={{ animationDelay: '0.8s' }}>✦</span>
              <span className="absolute left-[90%] bottom-2 text-[9px] text-sky-200 animate-frost-particle" style={{ animationDelay: '1.8s' }}>✧</span>
            </div>

            {/* "Spiderman" Real-Time Typing Easter Egg Overlay (5 Seconds) */}
            {spidermanActive && !zedo2050Active && (
              <div key={`spider-${spiderCycleKey}`} className="pointer-events-none absolute inset-0 rounded-3xl overflow-visible z-20 transition-opacity duration-500">
                {/* Red & Blue Dual Neon Rim */}
                <div className="absolute inset-0 rounded-3xl bg-gradient-to-r from-red-600/15 via-transparent to-blue-600/15" />

                {/* Top-Left Corner Spider Web */}
                <svg className="absolute top-0 left-0 w-14 h-14 text-red-400/65 rounded-tl-3xl" viewBox="0 0 64 64" fill="none">
                  <path d="M0 0 L64 0 M0 0 L0 64 M0 0 L52 52 M0 0 L60 24 M0 0 L24 60" stroke="currentColor" strokeWidth="1" />
                  <path d="M16 0 Q14 14 0 16 M32 0 Q26 26 0 32 M48 0 Q38 38 0 48" stroke="currentColor" strokeWidth="1" />
                </svg>

                {/* Bottom-Right Corner Spider Web */}
                <svg className="absolute bottom-0 right-0 w-14 h-14 text-blue-400/65 rounded-br-3xl rotate-180" viewBox="0 0 64 64" fill="none">
                  <path d="M0 0 L64 0 M0 0 L0 64 M0 0 L52 52 M0 0 L60 24 M0 0 L24 60" stroke="currentColor" strokeWidth="1" />
                  <path d="M16 0 Q14 14 0 16 M32 0 Q26 26 0 32 M48 0 Q38 38 0 48" stroke="currentColor" strokeWidth="1" />
                </svg>

                {/* Swinging Spider-Man Silhouette on Web Strand */}
                <div className="absolute -top-7 right-10 animate-spider-swing flex flex-col items-center">
                  <div className="w-px h-5 bg-gradient-to-b from-white/90 to-red-400/80 shadow-[0_0_6px_rgba(255,255,255,0.8)]" />
                  <svg className="w-8 h-8 drop-shadow-[0_0_10px_rgba(239,68,68,0.85)]" viewBox="0 0 48 48" fill="none">
                    {/* Mask / Head */}
                    <ellipse cx="24" cy="18" rx="9" ry="11" fill="#dc2626" stroke="#1e3a8a" strokeWidth="1.5" />
                    {/* White Eyes */}
                    <path d="M17.5 16.5 L22.5 19 L18.5 21 Z" fill="#ffffff" />
                    <path d="M30.5 16.5 L25.5 19 L29.5 21 Z" fill="#ffffff" />
                    {/* Suit Torso & Limbs */}
                    <path d="M18 28 L30 28 L27 40 L21 40 Z" fill="#1d4ed8" stroke="#dc2626" strokeWidth="1.5" />
                    <path d="M18 29 L11 23 M30 29 L37 22" stroke="#dc2626" strokeWidth="2.8" strokeLinecap="round" />
                  </svg>
                </div>
              </div>
            )}

            {/* "Zedo" Real-Time Typing Futuristic 2050s Robotic World Effect (10 Seconds) */}
            {zedo2050Active && (
              <div key={`zedo2050-${zedoCycleKey}`} className="pointer-events-none absolute inset-0 rounded-3xl overflow-visible z-20 animate-zedo-2050-lifecycle">
                {/* Inner Holographic HUD Grid, Scanline & Ocean Neon Backdrop */}
                <div className="absolute inset-0 rounded-3xl overflow-hidden">
                  {/* Futuristic Circuit & HUD Grid */}
                  <div
                    className="absolute inset-0 opacity-30"
                    style={{
                      backgroundImage:
                        'linear-gradient(to right, rgba(34,211,238,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(99,102,241,0.2) 1px, transparent 1px)',
                      backgroundSize: '18px 18px',
                    }}
                  />

                  {/* Holographic Scanline */}
                  <div className="absolute inset-x-0 h-5 bg-gradient-to-b from-transparent via-cyan-400/25 to-transparent animate-zedo-scanline" />

                  {/* Glowing 2050s Cyber-Skyscrapers & Futuristic Buildings */}
                  <svg className="absolute bottom-3 left-0 right-0 w-full h-14 opacity-70" viewBox="0 0 400 60" preserveAspectRatio="none" fill="none">
                    {/* Distant Violet-Cyan Mega Towers */}
                    <path
                      d="M0 60 V36 H14 V24 H22 V10 L26 4 L30 10 V28 H44 V42 H58 V18 H72 V34 H90 V14 L96 6 L102 14 V38 H124 V26 H142 V44 H168 V20 H182 V8 L186 2 L190 8 V30 H212 V40 H236 V16 H252 V32 H274 V22 L282 10 L290 22 V38 H314 V18 H332 V42 H354 V12 L360 4 L366 12 V34 H384 V26 H400 V60 Z"
                      fill="url(#zedoCityGrad)"
                    />
                    {/* Skybridge & Neon Window Strips */}
                    <path d="M58 26 H90 M182 22 H236 M274 28 H314" stroke="#22d3ee" strokeWidth="1" strokeOpacity="0.8" />
                    <path d="M26 14 V24 M96 12 V28 M186 10 V24 M282 16 V30 M360 10 V28" stroke="#67e8f9" strokeWidth="1.2" strokeDasharray="2 2" />
                    {/* Holographic Circuit Corners */}
                    <path d="M8 10 H36 L44 18 M392 10 H364 L356 18" stroke="#38bdf8" strokeWidth="1" strokeOpacity="0.7" />
                    <defs>
                      <linearGradient id="zedoCityGrad" x1="0" y1="0" x2="400" y2="60" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#0891b2" stopOpacity="0.45" />
                        <stop offset="50%" stopColor="#4f46e5" stopOpacity="0.45" />
                        <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.45" />
                      </linearGradient>
                    </defs>
                  </svg>

                  {/* Shimmering Neon Ocean Water Waves at Base */}
                  <div className="absolute bottom-0 left-0 right-0 h-5 overflow-hidden opacity-85">
                    <svg className="w-[200%] h-full animate-zedo-wave-slow" viewBox="0 0 800 24" preserveAspectRatio="none" fill="none">
                      <path
                        d="M0 12 Q 25 4 50 12 T 100 12 T 150 12 T 200 12 T 250 12 T 300 12 T 350 12 T 400 12 T 450 12 T 500 12 T 550 12 T 600 12 T 650 12 T 700 12 T 750 12 T 800 12 V 24 H 0 Z"
                        fill="rgba(6, 182, 212, 0.25)"
                      />
                      <path
                        d="M0 12 Q 25 4 50 12 T 100 12 T 150 12 T 200 12 T 250 12 T 300 12 T 350 12 T 400 12 T 450 12 T 500 12 T 550 12 T 600 12 T 650 12 T 700 12 T 750 12 T 800 12"
                        stroke="#22d3ee"
                        strokeWidth="1.2"
                      />
                    </svg>
                    <svg className="w-[200%] h-full -mt-5 animate-zedo-wave-fast" viewBox="0 0 800 24" preserveAspectRatio="none" fill="none">
                      <path
                        d="M0 16 Q 20 10 40 16 T 80 16 T 120 16 T 160 16 T 200 16 T 240 16 T 280 16 T 320 16 T 360 16 T 400 16 T 440 16 T 480 16 T 520 16 T 560 16 T 600 16 T 640 16 T 680 16 T 720 16 T 760 16 T 800 16"
                        stroke="#a78bfa"
                        strokeWidth="1"
                        strokeOpacity="0.85"
                      />
                    </svg>
                  </div>
                </div>

                {/* 2050s Robotic Silhouette + Hovering Drones + Glowing Zedo Emblem Crest */}
                <div className="absolute -top-8 left-4 right-4 flex items-end justify-between">
                  {/* Futuristic Robotic Sentinel Silhouette */}
                  <div className="flex items-end gap-1.5 drop-shadow-[0_0_10px_rgba(34,211,238,0.8)]">
                    <svg className="w-8 h-8" viewBox="0 0 40 40" fill="none">
                      <rect x="13" y="6" width="14" height="10" rx="3" fill="#0f172a" stroke="#22d3ee" strokeWidth="1.5" />
                      <line x1="16" y1="11" x2="24" y2="11" stroke="#67e8f9" strokeWidth="2" strokeLinecap="round" />
                      <path d="M10 18 H30 L27 33 H13 Z" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.4" />
                      <circle cx="20" cy="24" r="2.2" fill="#22d3ee" />
                      <path d="M10 19 L5 27 M30 19 L35 27" stroke="#818cf8" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                    <svg className="w-5 h-5 animate-zedo-drone" viewBox="0 0 24 24" fill="none">
                      <ellipse cx="12" cy="12" rx="6" ry="3.5" fill="#0f172a" stroke="#22d3ee" strokeWidth="1.3" />
                      <circle cx="12" cy="12" r="1.4" fill="#22d3ee" />
                      <line x1="4" y1="9" x2="9" y2="9" stroke="#67e8f9" strokeWidth="1.2" />
                      <line x1="15" y1="9" x2="20" y2="9" stroke="#67e8f9" strokeWidth="1.2" />
                    </svg>
                  </div>

                  {/* Glowing Holographic Zedo Emblem Crest */}
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-neutral-950/90 border border-cyan-400/70 shadow-[0_0_16px_rgba(34,211,238,0.55)]">
                    <ZedoLogo sizeClass="w-5 h-5" roundedClass="rounded-md" showLockGlow />
                    <span className="text-[10px] font-mono tracking-widest text-cyan-300 font-bold">ZEDO 2050</span>
                  </div>
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.html,.css,.js,.json,.csv"
              onChange={handleFileUploadChange}
              className="hidden"
            />

            {attachedFile && (
              <div className="relative z-10 mb-2 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-neutral-950/90 border border-cyan-500/40 text-xs animate-fadeIn">
                <div className="flex items-center gap-2 min-w-0">
                  <Paperclip className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span className="font-mono text-cyan-300 truncate">{attachedFile.name}</span>
                  {attachedFile.size !== undefined && (
                    <span className="text-[10px] text-neutral-500 font-mono shrink-0">
                      ({Math.max(1, Math.round(attachedFile.size / 1024))} KB)
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setAttachedFile(null)}
                  title="Remove attached file"
                  className="text-neutral-400 hover:text-white transition-colors shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <input 
              type="text"
              value={inputMessage}
              onChange={e => handleInputTextChange(e.target.value)}
              placeholder={
                limitReached
                  ? "Chat paused due to limit..."
                  : isListening
                  ? "Listening... speak now"
                  : attachedFile
                  ? `Ask Zedo about ${attachedFile.name}...`
                  : "Ask Zedo"
              }
              disabled={limitReached}
              className="relative z-10 w-full bg-transparent text-sm text-white placeholder-neutral-500 px-2 py-1.5 focus:outline-none mb-2 disabled:opacity-50"
            />
            <div className="relative z-10 flex items-center justify-between pt-2 border-t border-neutral-800">
              <div className="flex items-center gap-2 relative">
                <button 
                  type="button" 
                  onClick={() => setPlusMenuOpen(prev => !prev)}
                  title="Attach file or start New Chat"
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors active:scale-95 ${
                    plusMenuOpen ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/50' : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                  }`}
                >
                  <Plus className="w-4 h-4" />
                </button>

                {plusMenuOpen && (
                  <div className="absolute bottom-10 left-0 w-48 bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl p-1.5 z-40 animate-fadeIn space-y-1">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs text-neutral-200 hover:bg-neutral-800 flex items-center gap-2.5 transition-colors"
                    >
                      <Paperclip className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Attach File</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlusMenuOpen(false);
                        handleNewChat();
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs text-neutral-200 hover:bg-neutral-800 flex items-center gap-2.5 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5 text-white" />
                      <span>New Chat</span>
                    </button>
                  </div>
                )}

                <div className="bg-neutral-800/80 border border-neutral-700/50 px-2.5 py-1 rounded-full text-[11px] font-mono text-neutral-300 flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 text-[#3b82f6]" />
                  <span>Zedo Core</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={limitReached || isGenerating}
                  title="Attach text or code file (.txt, .md, .html, .css, .js, .json, .csv)"
                  className="w-8 h-8 rounded-full bg-neutral-800 hover:bg-neutral-700 flex items-center justify-center text-neutral-300 transition-colors active:scale-95 disabled:opacity-40"
                >
                  <Paperclip className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleExportChatToFile}
                  title="Save Conversation to Files (.txt)"
                  className="w-8 h-8 rounded-full bg-neutral-800 hover:bg-neutral-700 flex items-center justify-center text-neutral-300 transition-colors active:scale-95"
                >
                  <Folder className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleToggleVoiceInput}
                  disabled={limitReached || isGenerating}
                  title={isListening ? "Stop listening" : "Voice-to-Text"}
                  aria-label={isListening ? "Stop listening" : "Start voice input"}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-all active:scale-95 disabled:opacity-40 ${
                    isListening
                      ? 'bg-red-600 text-white border border-red-400 shadow-[0_0_16px_rgba(239,68,68,0.85)] animate-pulse'
                      : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                  }`}
                >
                  <Mic className="w-4 h-4" />
                </button>
                <button 
                  type="submit" 
                  disabled={(!inputMessage.trim() && !attachedFile) || isGenerating || limitReached}
                  className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center hover:bg-neutral-200 transition-colors disabled:opacity-40 active:scale-95"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </form>

          {/* "Zedo Core" Model Selector Button & Live Remaining Counter Pill */}
          <div className="relative flex items-center justify-center gap-2 flex-wrap">
            <button
              onClick={() => setModelSelectorOpen(!modelSelectorOpen)}
              className="bg-neutral-900/90 hover:bg-neutral-800 border border-neutral-700/80 px-4 py-1.5 rounded-full text-xs font-mono text-neutral-300 flex items-center gap-2 shadow-lg transition-all duration-300 active:scale-95"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#3b82f6]" />
              <span>Zedo Core: <strong className="text-white">{selectedModel === 'premium' ? 'Premium Pass' : 'Regular Pass'}</strong></span>
            </button>

            <div
              className={`px-3 py-1.5 rounded-full text-[11px] font-mono border shadow-lg flex items-center gap-1.5 ${
                isOwner
                  ? 'bg-cyan-500/10 border-cyan-400/40 text-cyan-300'
                  : limitReached
                  ? 'bg-red-950/50 border-red-500/50 text-red-300'
                  : 'bg-neutral-900/90 border-neutral-700/80 text-neutral-300'
              }`}
            >
              <span>
                {isOwner
                  ? '∞ Unlimited'
                  : `${Math.max(0, maxMsgs - messageCount)}/${maxMsgs} left`}
              </span>
            </div>

            {/* Model Selector Menu with Smooth Scale/Fade Animation */}
            {modelSelectorOpen && (
              <div className="absolute bottom-10 bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl p-2 w-56 z-40 transform origin-bottom transition-all duration-300 ease-out animate-fadeIn space-y-1">
                <button
                  onClick={() => {
                    setSelectedModel('regular');
                    setModelSelectorOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between transition-colors ${selectedModel === 'regular' ? 'bg-neutral-800 text-white' : 'text-neutral-300 hover:bg-neutral-800/60'}`}
                >
                  <span>Regular Pass</span>
                  {selectedModel === 'regular' && <Check className="w-3.5 h-3.5 text-[#3b82f6]" />}
                </button>

                <button
                  onClick={() => {
                    if (effectivePremium) {
                      setSelectedModel('premium');
                      setModelSelectorOpen(false);
                    } else {
                      setVipModalOpen(true);
                      setModelSelectorOpen(false);
                    }
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between transition-colors ${!effectivePremium ? 'opacity-60 cursor-not-allowed' : ''} ${selectedModel === 'premium' ? 'bg-neutral-800 text-white' : 'text-neutral-300 hover:bg-neutral-800/60'}`}
                >
                  <div className="flex items-center gap-2">
                    <span>Premium Pass (VIP)</span>
                    {!effectivePremium && <Lock className="w-3 h-3 text-amber-400" />}
                  </div>
                  {selectedModel === 'premium' && <Check className="w-3.5 h-3.5 text-amber-400" />}
                </button>
              </div>
            )}
          </div>

        </div>

      </div>

      {/* CHAT HISTORY DRAWER with Smooth Left-to-Right Slide Animation */}
      {historyOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex z-50 transition-opacity duration-300 animate-fadeIn">
          <div className="bg-neutral-900 border-r border-neutral-800 w-80 h-full p-5 flex flex-col relative shadow-2xl transform transition-transform duration-300 ease-out translate-x-0">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5 text-[#3b82f6]" />
                <h3 className="text-base font-serif font-medium">Chat History</h3>
              </div>
              <button 
                onClick={() => {
                  setDeleteConfirmChatId(null);
                  setHistoryOpen(false);
                }}
                className="w-8 h-8 rounded-full bg-neutral-800 flex items-center justify-center text-neutral-400 hover:text-white transition-all active:scale-95"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              onClick={handleNewChat}
              className="w-full bg-white text-black font-semibold py-3 rounded-xl mb-3 hover:bg-neutral-200 transition-all active:scale-95 flex items-center justify-center gap-2 text-sm shadow-lg"
            >
              <Plus className="w-4 h-4" />
              <span>New Chat</span>
            </button>

            {/* Search Bar Inside Chat History */}
            <div className="relative mb-2.5">
              <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={historySearchQuery}
                onChange={e => setHistorySearchQuery(e.target.value)}
                placeholder="Search chat history..."
                className="w-full bg-neutral-950 border border-neutral-800 focus:border-cyan-500/60 rounded-xl pl-8 pr-8 py-2 text-xs text-white placeholder-neutral-500 focus:outline-none transition-colors"
              />
              {historySearchQuery && (
                <button
                  type="button"
                  onClick={() => setHistorySearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="text-[10px] font-mono text-neutral-500 mb-3 px-1">
              Tip: Press and hold any chat to delete
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {(() => {
                const normalizedQuery = historySearchQuery.trim().toLowerCase();
                const filtered = conversations.filter(c =>
                  !normalizedQuery || c.title.toLowerCase().includes(normalizedQuery)
                );

                if (conversations.length === 0) {
                  return (
                    <div className="text-center py-12 text-xs text-neutral-500 font-mono">
                      No saved conversations yet.<br />Your chats are saved automatically.
                    </div>
                  );
                }

                if (filtered.length === 0) {
                  return (
                    <div className="text-center py-12 text-xs text-neutral-500 font-mono">
                      No chats matching "{historySearchQuery.trim()}".
                    </div>
                  );
                }

                return [...filtered]
                  .sort((a, b) => {
                    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
                    return b.updatedAt - a.updatedAt;
                  })
                  .map(conv => {
                    const showDelete = deleteConfirmChatId === conv.id;
                    const isActive = conv.id === currentChatId;
                    return (
                      <div
                        key={conv.id}
                        onPointerDown={() => {
                          if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                          longPressTriggeredRef.current = false;
                          longPressTimerRef.current = setTimeout(() => {
                            longPressTriggeredRef.current = true;
                            setDeleteConfirmChatId(conv.id);
                            if (typeof navigator !== 'undefined' && navigator.vibrate) {
                              navigator.vibrate(25);
                            }
                          }, 500);
                        }}
                        onPointerUp={() => {
                          if (longPressTimerRef.current) {
                            clearTimeout(longPressTimerRef.current);
                            longPressTimerRef.current = null;
                          }
                        }}
                        onPointerLeave={() => {
                          if (longPressTimerRef.current) {
                            clearTimeout(longPressTimerRef.current);
                            longPressTimerRef.current = null;
                          }
                        }}
                        onPointerCancel={() => {
                          if (longPressTimerRef.current) {
                            clearTimeout(longPressTimerRef.current);
                            longPressTimerRef.current = null;
                          }
                        }}
                        onContextMenu={e => {
                          e.preventDefault();
                          setDeleteConfirmChatId(conv.id);
                        }}
                        onClick={() => {
                          if (longPressTriggeredRef.current) {
                            longPressTriggeredRef.current = false;
                            return;
                          }
                          if (showDelete) {
                            setDeleteConfirmChatId(null);
                            return;
                          }
                          handleSelectConversation(conv);
                        }}
                        className={`w-full text-left p-3 rounded-xl border transition-all group flex items-center gap-3 cursor-pointer select-none ${
                          showDelete
                            ? 'bg-red-950/30 border-red-500/60'
                            : isActive
                            ? 'bg-neutral-800/80 border-neutral-600'
                            : conv.pinned
                            ? 'bg-amber-500/[0.04] border-amber-500/30 hover:border-amber-400/50'
                            : 'bg-neutral-950/60 border-neutral-800 hover:border-neutral-700'
                        }`}
                      >
                        <MessageSquare className={`w-4 h-4 shrink-0 ${isActive ? 'text-cyan-400' : 'text-neutral-400 group-hover:text-white'}`} />
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-medium text-white truncate group-hover:text-[#3b82f6] transition-colors flex items-center gap-1.5">
                            {conv.pinned && <Pin className="w-3 h-3 text-amber-400 fill-amber-400 shrink-0" />}
                            <span className="truncate">{conv.title}</span>
                          </div>
                          <div className="text-[10px] text-neutral-500 font-mono mt-1 flex items-center gap-2">
                            <span>{new Date(conv.updatedAt).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                            {conv.pinned && <span className="text-amber-400/90">Pinned</span>}
                          </div>
                        </div>

                        {showDelete && (
                          <button
                            type="button"
                            onPointerDown={e => e.stopPropagation()}
                            onClick={e => {
                              e.stopPropagation();
                              handleDeleteConversationById(conv.id);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0 shadow-lg transition-colors active:scale-95"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    );
                  });
              })()}
            </div>

            {conversations.length > 0 && (
              <button
                onClick={() => {
                  if (confirm('Clear all chat history?')) {
                    setConversations([]);
                    setDeleteConfirmChatId(null);
                    try {
                      localStorage.setItem('zedo_conversations', JSON.stringify([]));
                    } catch {
                      // ignore storage errors
                    }
                    const newId = 'chat_' + Date.now();
                    setCurrentChatId(newId);
                    try {
                      localStorage.setItem('zedo_active_chat_id', newId);
                    } catch {
                      // ignore storage errors
                    }
                    setChatMessages([
                      {
                        id: '1',
                        sender: 'zedo',
                        text: isOwner
                          ? `${getGreeting()} Welcome back, Sir! How may I assist you today, Creator?`
                          : `${getGreeting()} How can I assist your supermassive intelligent workflow today?`,
                        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                      }
                    ]);
                  }
                }}
                className="mt-3 py-2 text-xs text-neutral-500 hover:text-red-400 transition-colors flex items-center justify-center gap-1.5 font-mono"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All History</span>
              </button>
            )}

            {/* User Profile Footer Card, Tier Status / VIP 2-Year Countdown & Red-Accented Log Out */}
            {(() => {
              const totalDays = 730;
              const msPerDay = 24 * 60 * 60 * 1000;
              const elapsedDays = Math.max(0, Math.floor((nowMs - installDate) / msPerDay));
              const remainingDays = Math.max(0, totalDays - elapsedDays);
              const progressPct = Math.min(100, Math.round((elapsedDays / totalDays) * 100));
              const providerLabel = authSession
                ? authSession.provider === 'facebook'
                  ? 'Facebook'
                  : authSession.provider === 'gmail'
                  ? 'Gmail'
                  : authSession.provider === 'instagram'
                  ? 'Instagram'
                  : 'Phone'
                : 'Owner Session';

              return (
                <div className="mt-3 pt-3 border-t border-neutral-800">
                  <div className="p-3 rounded-2xl bg-neutral-950/90 border border-neutral-800 space-y-2.5 shadow-inner">
                    <div className="flex items-center gap-2.5">
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                        isOwner
                          ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-300'
                          : isPremium
                          ? 'bg-amber-500/15 border-amber-400/50 text-amber-400'
                          : 'bg-neutral-900 border-neutral-700 text-neutral-300'
                      }`}>
                        {isOwner ? (
                          <Gem className="w-4 h-4" />
                        ) : isPremium ? (
                          <Crown className="w-4 h-4" />
                        ) : (
                          <User className="w-4 h-4" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {authSession ? authSession.identifier : isOwner ? 'Zedo Creator' : 'Zedo Member'}
                        </div>
                        <div className="text-[10px] font-mono text-neutral-500 truncate">
                          {providerLabel}
                        </div>
                      </div>
                    </div>

                    {isOwner ? (
                      <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-cyan-500/10 border border-cyan-400/30 text-[11px] font-semibold text-cyan-300">
                        <Gem className="w-3.5 h-3.5 shrink-0" />
                        <span>Official Owner & Creator</span>
                      </div>
                    ) : isPremium ? (
                      <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-amber-500/10 border border-amber-400/30 text-[11px] font-semibold text-amber-400">
                        <Crown className="w-3.5 h-3.5 shrink-0" />
                        <span>VIP Premium Member</span>
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-xl bg-neutral-900/90 border border-neutral-800 space-y-1.5">
                        <div className="flex items-center justify-between text-[10px] font-mono">
                          <span className="text-amber-300 font-semibold">VIP 2-Year Countdown</span>
                          <span className="text-neutral-300">{remainingDays}/{totalDays}d left</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-amber-500 to-yellow-300 rounded-full transition-all duration-500"
                            style={{ width: `${Math.max(2, progressPct)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <button
                      onClick={handleLogout}
                      className="w-full py-2 px-3 rounded-xl bg-red-950/30 hover:bg-red-950/60 border border-red-500/40 hover:border-red-400/70 text-xs font-semibold text-red-300 hover:text-red-200 transition-colors flex items-center justify-center gap-2"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Log Out</span>
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
          <div
            className="flex-1"
            onClick={() => {
              setDeleteConfirmChatId(null);
              setHistoryOpen(false);
            }}
          />
        </div>
      )}

      {/* RENAME MODAL */}
      {renameModalOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-sm w-full p-6 text-white relative shadow-2xl">
            <button 
              onClick={() => setRenameModalOpen(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-neutral-800 flex items-center justify-center text-neutral-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>

            <h3 className="text-lg font-serif mb-2">Rename Conversation</h3>
            <input 
              type="text"
              value={newChatTitle}
              onChange={e => setNewChatTitle(e.target.value)}
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2.5 text-sm text-white mb-4 focus:outline-none focus:border-neutral-600"
              placeholder="Enter new title..."
            />
            <div className="flex gap-3">
              <button 
                onClick={() => setRenameModalOpen(false)}
                className="flex-1 bg-neutral-800 text-neutral-300 font-medium py-2.5 rounded-xl hover:bg-neutral-700 transition-colors text-xs"
              >
                Cancel
              </button>
              <button 
                onClick={() => {
                  if (newChatTitle.trim()) {
                    setConversations(prev => prev.map(c => c.id === currentChatId ? { ...c, title: newChatTitle.trim() } : c));
                    setShareToast('Conversation renamed!');
                    setTimeout(() => setShareToast(null), 2500);
                  }
                  setRenameModalOpen(false);
                }}
                className="flex-1 bg-white text-black font-medium py-2.5 rounded-xl hover:bg-neutral-200 transition-colors text-xs"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIP GAMEPASS & PREMIUM MODAL */}
      {vipModalOpen && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-sm w-full p-6 text-center text-white relative shadow-2xl">
            <button 
              onClick={() => setVipModalOpen(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-neutral-800 flex items-center justify-center text-neutral-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-14 h-14 rounded-full bg-amber-500/10 border border-amber-500/40 flex items-center justify-center mx-auto mb-4 shadow-xl">
              <Crown className="w-7 h-7 text-amber-400 animate-pulse" />
            </div>

            <h3 className="text-lg font-serif mb-1">VIP Gamepass (Premium)</h3>
            <p className="text-xs text-neutral-400 mb-6">
              {isOwner ? "Owner Status: Unlocked by default with full limit exemptions." : isPremium ? "VIP Premium Active (50 msgs / 6h reset)." : "Standard User (20 msgs / 4h reset). Unlocks automatically after 2 years of app usage."}
            </p>

            <div className="space-y-3">
              <div className="bg-neutral-950 p-3.5 rounded-xl border border-neutral-800 text-left text-xs space-y-2 font-mono">
                <div className="flex justify-between">
                  <span className="text-neutral-400">Status:</span>
                  <span className="text-amber-400 font-bold">{isOwner ? 'OWNER (VIP)' : isPremium ? 'VIP PREMIUM' : 'STANDARD'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-400">Message Limit:</span>
                  <span className="text-white">{isOwner ? 'Unlimited' : isPremium ? '50 Messages' : '20 Messages'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-400">Reset Period:</span>
                  <span className="text-white">{isOwner ? 'None' : isPremium ? '6 Hours' : '4 Hours'}</span>
                </div>
              </div>

              {!isPremium && !isOwner && (
                <button 
                  onClick={() => {
                    setIsPremium(true);
                    localStorage.setItem('zedo_is_premium', 'true');
                  }}
                  className="w-full bg-gradient-to-r from-amber-500 to-amber-600 text-black font-semibold py-3 rounded-xl hover:opacity-90 transition-opacity text-sm shadow-lg flex items-center justify-center gap-2"
                >
                  <Crown className="w-4 h-4" />
                  <span>Activate VIP Gamepass (Demo)</span>
                </button>
              )}

              <button 
                onClick={() => {
                  const newOwner = !isOwner;
                  setIsOwner(newOwner);
                  if (newOwner) setIsPremium(true);
                  localStorage.setItem('zedo_is_owner', String(newOwner));
                  if (!newOwner && !authSession) {
                    setVipModalOpen(false);
                    setViewMode('login');
                  }
                }}
                className="w-full bg-neutral-800 text-neutral-300 font-medium py-2.5 rounded-xl hover:bg-neutral-700 transition-colors text-xs"
              >
                {isOwner ? 'Disable Owner Mode' : 'Enable Owner Mode'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 18+ Verification Modal for File Generation */}
      {show18Modal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-sm w-full p-6 text-center text-white relative shadow-2xl">
            <div className="w-12 h-12 rounded-full bg-neutral-800 border border-neutral-700 flex items-center justify-center mx-auto mb-4">
              <Lock className="w-6 h-6 text-amber-400" />
            </div>
            <h3 className="text-lg font-serif mb-2">18+ Age Verification Required</h3>
            <p className="text-xs text-neutral-400 mb-6 leading-relaxed">
              Zedo security policy mandates age verification (18+) before requesting or downloading generated script and document files (.lua, .html, .py, etc.).
            </p>
            <div className="space-y-3">
              <button 
                onClick={() => {
                  setIs18PlusVerified(true);
                  setShow18Modal(false);
                }}
                className="w-full bg-white text-black font-medium py-3 rounded-xl hover:bg-neutral-200 transition-colors text-sm"
              >
                I am 18 years old or above (Verify)
              </button>
              <button 
                onClick={() => setShow18Modal(false)}
                className="w-full bg-neutral-800 text-neutral-300 font-medium py-2.5 rounded-xl hover:bg-neutral-700 transition-colors text-xs"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GEMINI API KEY SETTINGS MODAL */}
      {apiKeyModalOpen && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-fadeIn">
          <form
            onSubmit={handleSaveApiKeyModal}
            className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-sm w-full p-6 text-white relative shadow-2xl"
          >
            <button
              type="button"
              onClick={() => {
                setPendingActionAfterKey(null);
                setApiKeyModalOpen(false);
              }}
              aria-label="Close settings"
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-neutral-800 flex items-center justify-center text-neutral-400 hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-12 h-12 rounded-full bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center mx-auto mb-4 shadow-lg">
              <Key className="w-5 h-5 text-cyan-300" />
            </div>

            <h3 className="text-lg font-serif text-center mb-1.5">Zedo Core API Key</h3>
            <p className="text-xs text-neutral-400 text-center leading-relaxed mb-4">
              Paste your free Gemini API key below. It is saved only in your browser&apos;s localStorage so Zedo works directly without a backend server.
            </p>

            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="mb-4 w-full py-2.5 px-3 rounded-xl bg-neutral-950 border border-cyan-500/30 hover:border-cyan-400/60 text-xs text-cyan-300 hover:text-cyan-200 flex items-center justify-center gap-2 transition-colors"
            >
              <span>Get a free Gemini API key at Google AI Studio</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>

            <div className="relative mb-4">
              <input
                type={showApiKeyValue ? 'text' : 'password'}
                value={apiKeyDraft}
                onChange={e => setApiKeyDraft(e.target.value)}
                placeholder="Paste your Gemini API key (AIza...)"
                autoComplete="off"
                spellCheck={false}
                autoFocus
                className="w-full bg-neutral-950 border border-neutral-800 focus:border-cyan-400/60 rounded-xl pl-3.5 pr-10 py-3 text-xs text-white font-mono focus:outline-none placeholder:text-neutral-500"
              />
              <button
                type="button"
                onClick={() => setShowApiKeyValue(prev => !prev)}
                aria-label={showApiKeyValue ? 'Hide API key' : 'Show API key'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-neutral-400 hover:text-white transition-colors"
              >
                {showApiKeyValue ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingActionAfterKey(null);
                  setApiKeyModalOpen(false);
                }}
                className="flex-1 bg-neutral-800 text-neutral-300 font-medium py-2.5 rounded-xl hover:bg-neutral-700 transition-colors text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 bg-white text-black font-semibold py-2.5 rounded-xl hover:bg-neutral-200 transition-colors text-xs"
              >
                Save Key
              </button>
            </div>

            {geminiApiKey.trim() && (
              <button
                type="button"
                onClick={() => {
                  saveStoredGeminiApiKey('');
                  setGeminiApiKey('');
                  setApiKeyDraft('');
                  setPendingActionAfterKey(null);
                  setApiKeyModalOpen(false);
                  setShareToast('API key cleared from this browser.');
                  setTimeout(() => setShareToast(null), 2500);
                }}
                className="mt-2.5 w-full py-2 rounded-xl text-[11px] text-red-400 hover:bg-red-950/40 transition-colors"
              >
                Remove Saved Key
              </button>
            )}
          </form>
        </div>
      )}

    </div>
  );
}
