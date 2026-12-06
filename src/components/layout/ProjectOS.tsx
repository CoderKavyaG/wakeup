"use client";

import React, { useState, useEffect, useRef } from "react";
import { machineConnection } from "@/lib/machineConnection";
import { motion, AnimatePresence } from "framer-motion";
import { useProjectStore, Project } from "@/store/useProjectStore";
import { useNoteStore } from "@/store/useNoteStore";
import { useProjectOSStore } from "@/store/useProjectOSStore";
import { useBootstrapStore } from "@/store/useBootstrapStore";
import { ProjectsPortfolioView } from "./ProjectsPortfolioView";
import { ProjectControlRoom } from "./ProjectControlRoom";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "../ui/card";
import {
  Folder,
  GitBranch,
  ExternalLink,
  Trash2,
  CheckCircle2,
  Plus,
  ArrowLeft,
  Star,
  Globe,
  Settings,
  Image,
  FileText,
  Calendar,
  Check,
  CheckSquare,
  AlertCircle,
  Copy,
  PlusCircle,
  RefreshCw,
  FolderOpen,
  Code2,
  Lightbulb,
  FlaskConical,
  BookOpen,
  Search,
  Sparkles,
  ChevronRight,
  Pencil,
  Activity,
  X,
  Terminal,
  Mic,
  Play,
  Pause,
  GripHorizontal,
  Sun,
  Moon
} from "lucide-react";
import ProjectTasksTab from "./ProjectTasksTab";
import ProjectOSCommandPalette from "./ProjectOSCommandPalette";

const PHASES = [
  { id: 'launched', label: 'Launched', dotColor: 'bg-green-400' },
  { id: 'in_development', label: 'In Development', dotColor: 'bg-blue-400' },
  { id: 'sketching', label: 'Sketching', dotColor: 'bg-amber-400' },
  { id: 'idea', label: 'Idea Phase', dotColor: 'bg-white/30' },
];

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'ideas', label: 'Ideas' },
  { id: 'media', label: 'Media' },
];

function getProjectFaviconUrl(project: Project): string | null {
  let domain = "";
  if (project.liveUrl) {
    try {
      const cleanUrl = project.liveUrl.startsWith('http') ? project.liveUrl : `https://${project.liveUrl}`;
      domain = new URL(cleanUrl).hostname;
    } catch {
      const match = project.liveUrl.match(/(?:https?:\/\/)?([^/]+)/);
      if (match) domain = match[1];
    }
  } else if (project.githubUrl) {
    try {
      const cleanUrl = project.githubUrl.startsWith('http') ? project.githubUrl : `https://${project.githubUrl}`;
      domain = new URL(cleanUrl).hostname;
      if (domain === "github.com") {
        return `https://www.google.com/s2/favicons?domain=github.com&sz=32`;
      }
    } catch {
      const match = project.githubUrl.match(/(?:https?:\/\/)?([^/]+)/);
      if (match) domain = match[1];
    }
  }

  if (domain) {
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`;
  }

  return null;
}


const timeAgo = (dateInput: any) => {
  if (!dateInput) return "never";
  const date = new Date(dateInput);
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
};

// ─────────────────────────────────────────────
// Subcomponents
// ─────────────────────────────────────────────

function PhaseBadge({ project }: { project: Project }) {
  const [open, setOpen] = useState(false);
  const phase = PHASES.find(p => p.id === project.phase) || PHASES[3];
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  async function changePhase(newPhase: string) {
    try {
      await fetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phase: newPhase })
      });
      useProjectStore.getState().updateProject(project.id, { phase: newPhase as any });
    } catch (err) {
      console.error(err);
    }
    setOpen(false);
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <button onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/[0.05] border border-white/[0.08] text-xs text-white/60 hover:bg-white/[0.08] transition-colors cursor-pointer select-none">
        <span className={`w-1.5 h-1.5 rounded-full ${phase.dotColor}`} />
        {phase.label}
        <span className="text-white/30 text-[9px]">▼</span>
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 bg-[#15151b] border border-white/10 rounded-lg overflow-hidden shadow-xl z-20 w-44">
          {PHASES.map(p => (
            <button key={p.id} onClick={() => changePhase(p.id)}
              className={`w-full text-left px-3 py-2.5 text-xs flex items-center gap-2 hover:bg-white/5 transition-colors cursor-pointer
                ${project.phase === p.id ? 'text-white font-medium bg-white/[0.02]' : 'text-white/50'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${p.dotColor}`} />
              {p.label}
              {project.phase === p.id && <span className="ml-auto text-purple-400">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── 2. Ideas Tab ──
const STATUS_COLS = [
  { id: 'raw', label: 'Raw Ideas', color: 'text-white/40', borderColor: 'border-white/[0.06]', dotColor: 'bg-white/30' },
  { id: 'validated', label: 'Validated', color: 'text-purple-400/80', borderColor: 'border-purple-500/20', dotColor: 'bg-purple-400' },
];

function timeAgoShort(date: string) {
  const d = new Date(date);
  const now = Date.now();
  const diff = now - d.getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

interface Idea {
  id: string;
  content: string;
  source: string;
  status: string;
  starred: boolean;
  createdAt: string;
  projectId: string | null;
}

interface IdeaCardProps {
  idea: Idea;
  projectId: string;
  onUpdate: (id: string, updates: Partial<Idea>) => void;
  onDelete: (id: string) => void;
}

function IdeaCard({ idea, projectId, onUpdate, onDelete }: IdeaCardProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(idea.content);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, [editing]);

  const saveEdit = async () => {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === idea.content) { setEditing(false); return; }
    // Optimistic
    onUpdate(idea.id, { content: trimmed });
    setEditing(false);
    try {
      await fetch(`/api/projects/${projectId}/ideas?ideaId=${idea.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: trimmed }),
      });
    } catch { }
  };

  const handleStarClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onUpdate(idea.id, { starred: !idea.starred });
    fetch(`/api/projects/${projectId}/ideas?ideaId=${idea.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ starred: !idea.starred }),
    }).catch(() => { });
  };

  return (
    <div
      draggable={!editing}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", idea.id);
      }}
      className="bg-white/[0.03] border border-white/[0.06] rounded-lg p-3 group relative hover:border-white/10 hover:border-purple-500/20 transition-all cursor-grab active:cursor-grabbing select-none"
    >
      {/* Source badge */}
      {idea.source !== 'manual' && (
        <div className="flex items-center gap-1 mb-1.5">
          <span className="text-[9px] px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-400/70 border border-purple-500/20 font-mono">
            via {idea.source}
          </span>
        </div>
      )}

      {/* Content — click to edit */}
      {editing ? (
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onBlur={saveEdit}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit(); }
            if (e.key === 'Escape') { setDraft(idea.content); setEditing(false); }
          }}
          className="w-full bg-transparent text-xs text-white/80 resize-none outline-none leading-relaxed min-h-[60px] placeholder:text-white/20"
          rows={3}
        />
      ) : (
        <p
          className="text-xs text-white/70 leading-relaxed cursor-text select-text"
          onClick={() => setEditing(true)}
        >
          {idea.content}
        </p>
      )}

      {/* Footer — shown on hover */}
      <div className="flex items-center justify-between mt-2 pt-1.5 opacity-0 group-hover:opacity-100 transition-opacity border-t border-white/[0.04]">
        <span className="text-[9px] text-white/25 font-mono">{timeAgoShort(idea.createdAt)}</span>
        <div className="flex items-center gap-1">
          {/* Star */}
          <button
            onClick={handleStarClick}
            className={`w-5 h-5 flex items-center justify-center rounded transition-colors cursor-pointer ${idea.starred ? 'text-amber-400' : 'text-white/25 hover:text-amber-400'}`}
            title={idea.starred ? 'Unstar' : 'Star idea'}
          >
            <Star className={`w-3 h-3 ${idea.starred ? 'fill-amber-400' : ''}`} />
          </button>
          {/* Status move */}
          <select
            value={idea.status}
            onChange={e => onUpdate(idea.id, { status: e.target.value })}
            onClick={e => e.stopPropagation()}
            className="text-[9px] bg-black/50 border border-white/10 text-white/40 rounded px-1 py-0.5 outline-none cursor-pointer hover:text-white/70 transition-colors"
          >
            {STATUS_COLS.map(s => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
          {/* Delete */}
          <button
            onClick={() => onDelete(idea.id)}
            className="w-5 h-5 flex items-center justify-center text-white/20 hover:text-red-400 transition-colors cursor-pointer rounded"
            title="Delete"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
}

interface CanvasItem {
  id: string;
  type: "text" | "image" | "voice";
  x: number;
  y: number;
  text: string;
  url: string;
  w?: number;
  h?: number;
  name?: string;
}

function IdeaCanvasView({ project }: { project: Project }) {
  const { selectProject } = useProjectOSStore();
  const [items, setItems] = useState<CanvasItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [isLightMode, setIsLightMode] = useState(false);

  // Recording states
  const [recording, setRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingIntervalRef = useRef<any>(null);

  // Drag states
  const canvasRef = useRef<HTMLDivElement>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragStartOffset = useRef({ x: 0, y: 0 });
  const mousePos = useRef({ x: 200, y: 200 });

  // Resize states
  const [resizingId, setResizingId] = useState<string | null>(null);
  const resizeStartSize = useRef({ w: 0, h: 0 });
  const resizeStartMouse = useRef({ x: 0, y: 0 });

  // AI brainstorm states
  const [aiLoading, setAiLoading] = useState(false);

  const fetchItems = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/ideas`);
      if (res.ok) {
        const data = await res.json();
        const parsed = data
          .filter((idea: any) => idea.content && idea.content.startsWith('{"type":'))
          .map((idea: any) => {
            try {
              const p = JSON.parse(idea.content);
              return {
                id: idea.id,
                type: p.type,
                x: p.x ?? 150,
                y: p.y ?? 150,
                text: p.text || "",
                url: p.url || "",
                w: p.w,
                h: p.h,
                name: p.name || "",
              };
            } catch {
              return null;
            }
          })
          .filter(Boolean) as CanvasItem[];
        setItems(parsed);
      }
    } catch { }
    finally { setLoading(false); }
  };

  useEffect(() => {
    fetchItems();
  }, [project.id]);

  const handleMouseMove = (e: React.MouseEvent) => {
    const canvasRect = canvasRef.current?.getBoundingClientRect();
    if (canvasRect) {
      mousePos.current = {
        x: e.clientX - canvasRect.left,
        y: e.clientY - canvasRect.top
      };
    }

    if (draggingId) {
      const x = e.clientX - dragStartOffset.current.x;
      const y = e.clientY - dragStartOffset.current.y;
      setItems(prev => prev.map(item =>
        item.id === draggingId ? { ...item, x, y } : item
      ));
    } else if (resizingId) {
      const deltaX = e.clientX - resizeStartMouse.current.x;
      const deltaY = e.clientY - resizeStartMouse.current.y;

      const newWidth = Math.max(120, resizeStartSize.current.w + deltaX);
      const newHeight = Math.max(100, resizeStartSize.current.h + deltaY);

      setItems(prev => prev.map(item =>
        item.id === resizingId ? { ...item, w: newWidth, h: newHeight } : item
      ));
    }
  };

  const handleMouseDown = (id: string, e: React.MouseEvent) => {
    if (e.button !== 0) return; // Left click only
    setDraggingId(id);
    const item = items.find(i => i.id === id);
    if (item) {
      dragStartOffset.current = {
        x: e.clientX - item.x,
        y: e.clientY - item.y
      };
    }
    e.stopPropagation();
  };

  const handleResizeMouseDown = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setResizingId(id);
    const item = items.find(i => i.id === id);
    if (item) {
      resizeStartSize.current = {
        w: item.w || 240,
        h: item.h || 180,
      };
      resizeStartMouse.current = {
        x: e.clientX,
        y: e.clientY,
      };
    }
  };

  const handleMouseUp = async () => {
    if (draggingId) {
      const draggedItem = items.find(i => i.id === draggingId);
      if (draggedItem) {
        try {
          await fetch(`/api/projects/${project.id}/ideas?ideaId=${draggedItem.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              content: JSON.stringify({
                type: draggedItem.type,
                x: draggedItem.x,
                y: draggedItem.y,
                text: draggedItem.text,
                url: draggedItem.url,
                w: draggedItem.w,
                h: draggedItem.h,
                name: draggedItem.name,
              })
            })
          });
        } catch (err) {
          console.error(err);
        }
      }
      setDraggingId(null);
    } else if (resizingId) {
      const resizedItem = items.find(i => i.id === resizingId);
      if (resizedItem) {
        try {
          await fetch(`/api/projects/${project.id}/ideas?ideaId=${resizedItem.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              content: JSON.stringify({
                type: resizedItem.type,
                x: resizedItem.x,
                y: resizedItem.y,
                text: resizedItem.text,
                url: resizedItem.url,
                w: resizedItem.w,
                h: resizedItem.h,
                name: resizedItem.name,
              })
            })
          });
        } catch (err) {
          console.error(err);
        }
      }
      setResizingId(null);
    }
  };

  const spawnNote = async (text: string, x: number, y: number) => {
    const payloadContent = JSON.stringify({ type: "text", x, y, text, url: "", w: 208, h: 140, name: "" });
    try {
      const res = await fetch(`/api/projects/${project.id}/ideas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: payloadContent, status: 'raw' }),
      });
      if (res.ok) {
        const saved = await res.json();
        setItems(prev => [...prev, { id: saved.id, type: "text", x, y, text, url: "", w: 208, h: 140, name: "" }]);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleTextChange = async (id: string, newText: string) => {
    setItems(prev => prev.map(item => item.id === id ? { ...item, text: newText } : item));
    const item = items.find(i => i.id === id);
    if (!item) return;

    try {
      await fetch(`/api/projects/${project.id}/ideas?ideaId=${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: JSON.stringify({
            type: item.type,
            x: item.x,
            y: item.y,
            text: newText,
            url: item.url,
            w: item.w,
            h: item.h,
            name: item.name,
          })
        })
      });
    } catch (err) {
      console.error(err);
    }
  };

  const handleNameChange = async (id: string, newName: string) => {
    setItems(prev => prev.map(item => item.id === id ? { ...item, name: newName } : item));
    const item = items.find(i => i.id === id);
    if (!item) return;

    try {
      await fetch(`/api/projects/${project.id}/ideas?ideaId=${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: JSON.stringify({
            type: item.type,
            x: item.x,
            y: item.y,
            text: item.text,
            url: item.url,
            w: item.w,
            h: item.h,
            name: newName,
          })
        })
      });
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      const itemsList = e.clipboardData?.items;
      if (!itemsList) return;

      for (let i = 0; i < itemsList.length; i++) {
        const fileItem = itemsList[i];
        if (fileItem.type.indexOf("image") !== -1) {
          const file = fileItem.getAsFile();
          if (file) {
            const base64 = await convertFileToBase64(file);
            const dims = await getImageDimensions(base64);
            const maxWidth = 300;
            const width = dims.w > maxWidth ? maxWidth : dims.w;
            const height = Math.round((width / dims.w) * dims.h);
            spawnImage(base64, mousePos.current.x, mousePos.current.y, width, height);
          }
        }
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, []);

  function convertFileToBase64(file: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = error => reject(error);
    });
  }

  function getImageDimensions(base64: string): Promise<{ w: number; h: number }> {
    return new Promise((resolve) => {
      const img = new window.Image();
      img.src = base64;
      img.onload = () => {
        resolve({ w: img.naturalWidth || img.width, h: img.naturalHeight || img.height });
      };
      img.onerror = () => {
        resolve({ w: 240, h: 180 });
      };
    });
  }

  const spawnImage = async (base64: string, x: number, y: number, w = 240, h = 180) => {
    const payloadContent = JSON.stringify({ type: "image", x, y, text: "", url: base64, w, h, name: "" });
    try {
      const res = await fetch(`/api/projects/${project.id}/ideas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: payloadContent, status: 'raw' }),
      });
      if (res.ok) {
        const saved = await res.json();
        setItems(prev => [...prev, { id: saved.id, type: "image", x, y, text: "", url: base64, w, h, name: "" }]);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      const chunks: Blob[] = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(chunks, { type: 'audio/webm' });
        const base64Audio = await convertFileToBase64(audioBlob);
        spawnVoiceNote(base64Audio, mousePos.current.x || 300, mousePos.current.y || 300);
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setRecording(true);
      setRecordingTime(0);
      recordingIntervalRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);
    } catch (err) {
      console.error(err);
      alert("Microphone access is required to capture voice notes.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      if (recordingIntervalRef.current) {
        clearInterval(recordingIntervalRef.current);
      }
    }
  };

  const spawnVoiceNote = async (base64Audio: string, x: number, y: number) => {
    const payloadContent = JSON.stringify({ type: "voice", x, y, text: "", url: base64Audio, w: 240, h: 80, name: "" });
    try {
      const res = await fetch(`/api/projects/${project.id}/ideas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: payloadContent, status: 'raw' }),
      });
      if (res.ok) {
        const saved = await res.json();
        setItems(prev => [...prev, { id: saved.id, type: "voice", x, y, text: "", url: base64Audio, w: 240, h: 80, name: "" }]);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const deleteItem = async (id: string) => {
    setItems(prev => prev.filter(i => i.id !== id));
    try {
      await fetch(`/api/projects/${project.id}/ideas?ideaId=${id}`, { method: 'DELETE' });
    } catch (err) {
      console.error(err);
    }
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const canvasRect = canvasRef.current?.getBoundingClientRect();
    if (canvasRect) {
      const x = e.clientX - canvasRect.left;
      const y = e.clientY - canvasRect.top;
      spawnNote("Brainstorm idea...", x, y);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const fileType = file.type;

    if (fileType.startsWith("image/")) {
      const base64 = await convertFileToBase64(file);
      const dims = await getImageDimensions(base64);
      const maxWidth = 300;
      const width = dims.w > maxWidth ? maxWidth : dims.w;
      const height = Math.round((width / dims.w) * dims.h);
      spawnImage(base64, 250, 250, width, height);
    } else if (fileType.startsWith("audio/")) {
      const base64 = await convertFileToBase64(file);
      spawnVoiceNote(base64, 250, 250);
    } else if (fileType.startsWith("text/") || file.name.endsWith(".md") || file.name.endsWith(".txt")) {
      const reader = new FileReader();
      reader.onload = async (event) => {
        const text = event.target?.result as string;
        if (text) {
          spawnNote(text.substring(0, 1000), 250, 250);
        }
      };
      reader.readAsText(file);
    } else {
      alert("Unsupported file type! Please upload an image, audio file, or plain text document.");
    }

    e.target.value = "";
  };

  const askAIWhiteboard = async () => {
    const textNotes = items.filter(i => i.type === 'text' && i.text.trim() !== "" && i.text !== "Brainstorm note...").map(i => i.text);
    if (textNotes.length === 0) {
      spawnNote("Add some notes here first, then click AI to brainstorm with them!", 250, 250);
      return;
    }

    setAiLoading(true);
    try {
      const res = await fetch('/api/cockpit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `I am brainstorming ideas on a canvas for the project "${project.name}". Here are my current notes: ${textNotes.map((n, i) => `[Note ${i + 1}]: ${n}`).join(" | ")}. Suggest 1 highly creative next feature, design choice, or improvement for this project. Keep it under 2 short sentences.`
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        spawnNote(errData.error || "AI unavailable. Please check AI Settings.", 250, 250);
        setAiLoading(false);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let fullText = "";

      const tempId = `ai-temp-${Date.now()}`;
      const spawnX = 350;
      const spawnY = 250;

      setItems(prev => [...prev, {
        id: tempId,
        type: "text",
        x: spawnX,
        y: spawnY,
        text: "Thinking...",
        url: "",
        w: 240,
        h: 140,
        name: "AI Suggestion"
      }]);

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value);
        const lines = chunk.split('\n');
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6);
            if (data === '[DONE]') continue;
            try {
              const parsed = JSON.parse(data);
              const token = parsed.choices?.[0]?.delta?.content || '';
              fullText += token;
            } catch {
              fullText += data;
            }
          } else if (line.trim() && !line.startsWith(':') && !line.startsWith('event:')) {
            fullText += line;
          }
        }
        setItems(prev => prev.map(item => item.id === tempId ? { ...item, text: fullText } : item));
      }

      const payloadContent = JSON.stringify({ type: "text", x: spawnX, y: spawnY, text: fullText, url: "", w: 240, h: 140, name: "AI Suggestion" });
      const dbRes = await fetch(`/api/projects/${project.id}/ideas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: payloadContent, status: 'raw' }),
      });
      if (dbRes.ok) {
        const saved = await dbRes.json();
        setItems(prev => prev.map(item => item.id === tempId ? { ...item, id: saved.id } : item));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div
      ref={canvasRef}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onDoubleClick={handleCanvasDoubleClick}
      className={`flex-1 h-full relative select-none overflow-hidden cursor-crosshair transition-colors duration-200 ${isLightMode ? 'bg-[#f8f9fa] text-slate-900' : 'bg-black text-[#E8E9EB]'}`}
      style={{
        backgroundColor: isLightMode ? '#f8f9fa' : '#070709',
        backgroundImage: isLightMode
          ? 'radial-gradient(rgba(0, 0, 0, 0.08) 1px, transparent 1px)'
          : 'radial-gradient(rgba(245, 158, 11, 0.15) 1px, transparent 1px)',
        backgroundSize: '24px 24px',
      }}
    >
      {/* Floating Canvas Header (Back & Phase Switch) */}
      <div className="absolute top-4 left-4 right-4 z-50 flex items-center justify-between pointer-events-none select-none">
        <button
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => selectProject(null)}
          className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#121217]/90 hover:bg-[#181822] border border-white/[0.08] text-[11px] font-semibold text-white/70 hover:text-white transition-all cursor-pointer shadow-lg backdrop-blur-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Dashboard Shell</span>
        </button>

        <div className="pointer-events-auto flex items-center gap-3 bg-[#121217]/90 border border-white/[0.08] px-3 py-1.5 rounded-lg shadow-lg backdrop-blur-sm">
          <span className="text-[11px] font-bold text-white/90">{project.name}</span>
          <div className="h-3 w-px bg-white/10" />
          <PhaseBadge project={project} />
          <div className="h-3 w-px bg-white/10" />
          <span className="text-[9px] font-medium text-amber-400/80 flex items-center gap-1.5">
            <AlertCircle className="w-3 h-3 text-amber-500" />
            Saved in Browser Storage
          </span>
        </div>
      </div>

      {/* Element cards */}
      {items.map(item => {
        const width = item.w || (item.type === 'image' ? 240 : item.type === 'voice' ? 240 : 208);
        const height = item.h || (item.type === 'image' ? 180 : 'auto');

        if (item.type === "image") {
          return (
            <div
              key={item.id}
              className={`absolute group select-none transition-shadow duration-200 z-10 cursor-grab active:cursor-grabbing ${isLightMode
                  ? 'hover:shadow-[0_0_25px_rgba(245,158,11,0.1)]'
                  : 'hover:shadow-[0_0_25px_rgba(245,158,11,0.15)]'
                }`}
              style={{
                left: item.x,
                top: item.y,
                width: width,
                height: height === 'auto' ? undefined : height,
                zIndex: draggingId === item.id ? 100 : 10,
                touchAction: 'none'
              }}
              onMouseDown={(e) => handleMouseDown(item.id, e)}
            >
              <img
                src={item.url}
                alt="Canvas image"
                className="w-full h-full object-cover rounded-lg pointer-events-none select-none border border-white/[0.04]"
              />

              {/* Delete button (X) top-right */}
              <button
                onClick={(e) => { e.stopPropagation(); deleteItem(item.id); }}
                className="absolute -top-2 -right-2 opacity-0 group-hover:opacity-100 flex items-center justify-center w-5 h-5 bg-red-955/95 hover:bg-red-900 border border-red-500/40 hover:border-red-500 rounded-full text-red-400 transition-all cursor-pointer shadow-md z-30"
                title="Delete image"
              >
                <X className="w-3 h-3" />
              </button>

              {/* Resize Handle (bottom-right corner) */}
              <div
                onMouseDown={(e) => handleResizeMouseDown(item.id, e)}
                className="absolute bottom-1 right-1 cursor-se-resize text-white/40 hover:text-amber-500 opacity-0 group-hover:opacity-100 transition-colors p-0.5 z-25"
                title="Drag to resize"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <line x1="10" y1="0" x2="0" y2="10" />
                  <line x1="10" y1="4" x2="4" y2="10" />
                </svg>
              </div>
            </div>
          );
        }

        return (
          <div
            key={item.id}
            className={`absolute group rounded-xl shadow-2xl border p-3 transition-shadow duration-200 select-none flex flex-col ${isLightMode
                ? 'bg-white border-slate-200/80 text-slate-800 hover:shadow-[0_0_25px_rgba(245,158,11,0.08)] hover:border-amber-500/30'
                : 'bg-[#121217]/95 border-white/[0.08] text-white hover:shadow-[0_0_25px_rgba(245,158,11,0.15)] hover:border-amber-500/20'
              }`}
            style={{
              left: item.x,
              top: item.y,
              width: width,
              height: height === 'auto' ? undefined : height,
              zIndex: draggingId === item.id ? 100 : 10,
              touchAction: 'none'
            }}
          >
            {/* Top Handle / Drag Bar */}
            <div
              onMouseDown={(e) => handleMouseDown(item.id, e)}
              className="flex items-center justify-between cursor-grab active:cursor-grabbing pb-2 mb-2 border-b border-white/[0.04] select-none"
            >
              <div className={`flex items-center gap-1 transition-colors ${isLightMode ? 'text-slate-400 group-hover:text-amber-500' : 'text-white/40 group-hover:text-amber-400/80'
                }`}>
                <GripHorizontal className="w-3.5 h-3.5" />
                <span className="text-[9px] font-mono uppercase tracking-widest font-semibold select-none">
                  {item.type === 'text' ? 'Note' : 'Voice'}
                </span>
              </div>

              <button
                onClick={(e) => { e.stopPropagation(); deleteItem(item.id); }}
                className="opacity-0 group-hover:opacity-100 flex items-center justify-center w-4.5 h-4.5 bg-red-950/40 hover:bg-red-900 border border-red-500/20 hover:border-red-500/50 rounded text-red-400 transition-all cursor-pointer shadow-md"
                title="Delete item"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>

            {item.type === "text" && (
              <div className="flex-1 flex flex-col min-h-0" onMouseDown={(e) => e.stopPropagation()}>
                <textarea
                  value={item.text}
                  onChange={(e) => handleTextChange(item.id, e.target.value)}
                  className={`w-full flex-1 bg-transparent border-none outline-none text-xs resize-none focus:ring-0 custom-scrollbar font-medium ${isLightMode ? 'text-slate-800 placeholder:text-slate-300' : 'text-white placeholder:text-white/20'
                    }`}
                  placeholder="Type notes..."
                />
              </div>
            )}

            {item.type === "voice" && (
              <div className="flex flex-col gap-2 flex-1" onMouseDown={(e) => e.stopPropagation()}>
                <div className="flex items-center gap-3">
                  <VoicePlayButton base64Audio={item.url} isLightMode={isLightMode} />
                  <div className="flex-1 min-w-0">
                    <input
                      type="text"
                      value={item.name || ""}
                      onChange={(e) => handleNameChange(item.id, e.target.value)}
                      placeholder="Voice note name..."
                      className={`w-full bg-transparent border-b border-transparent hover:border-white/10 focus:border-amber-500/50 outline-none text-[11px] font-bold focus:ring-0 p-0 ${isLightMode ? 'text-slate-800 placeholder:text-slate-300' : 'text-white/95 placeholder:text-white/40'
                        }`}
                    />
                    <div className={`text-[9px] font-mono mt-0.5 ${isLightMode ? 'text-slate-400' : 'text-white/40'}`}>Press to replay</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}

      {/* Floating Canvas Instructions */}
      {items.length === 0 && (
        <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center text-center p-8 select-none">
          <Lightbulb className={`w-12 h-12 mb-3 stroke-[1.2] animate-pulse ${isLightMode ? 'text-amber-500/40' : 'text-amber-400/40'}`} />
          <h2 className={`text-sm font-semibold ${isLightMode ? 'text-slate-400' : 'text-white/50'}`}>Idea Sandbox Canvas</h2>
          <p className={`text-[11px] mt-1 max-w-sm leading-relaxed ${isLightMode ? 'text-slate-500' : 'text-white/30'}`}>
            Double-click anywhere to spawn a sticky note.<br />
            Paste an image (`Ctrl + V`) to import. Use the toolbar to record voice or upload assets.<br />
            <span className="text-[10px] text-amber-400/80 block mt-2 font-semibold">⚠️ All notes and media uploaded here are saved in your browser&apos;s local storage, not in the app databases.</span>
          </p>
        </div>
      )}

      {/* Bottom Floating Canvas Toolbar */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-4 bg-zinc-950/85 border border-white/10 px-4 py-2.5 rounded-2xl shadow-[0_10px_30px_rgba(0,0,0,0.5)] backdrop-blur-md">
        <button
          onClick={() => spawnNote("Brainstorm note...", 200, 200)}
          className="flex items-center justify-center p-2 rounded-xl bg-white/5 hover:bg-white/10 hover:text-white text-white/70 transition-all cursor-pointer border border-white/5"
          title="Add Note (or double-click canvas)"
        >
          <FileText className="w-4 h-4" />
        </button>

        <label
          className="flex items-center justify-center p-2 rounded-xl bg-white/5 hover:bg-white/10 hover:text-white text-white/70 transition-all cursor-pointer border border-white/5"
          title="Upload Asset (Image, Audio, or Text)"
        >
          <input
            type="file"
            accept="image/*,audio/*,text/plain,text/markdown,.md,.txt"
            onChange={handleFileUpload}
            className="hidden"
          />
          <PlusCircle className="w-4 h-4" />
        </label>

        {recording ? (
          <button
            onClick={stopRecording}
            className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs transition-all cursor-pointer border border-red-500 animate-pulse animate-duration-1000"
            title="Stop recording"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Recording {recordingTime}s</span>
          </button>
        ) : (
          <button
            onClick={startRecording}
            className="flex items-center justify-center p-2 rounded-xl bg-white/5 hover:bg-white/10 hover:text-white text-white/70 transition-all cursor-pointer border border-white/5"
            title="Record Voice Note"
          >
            <Mic className="w-4 h-4" />
          </button>
        )}

        <div className="w-px h-5 bg-white/10" />

        <button
          onClick={() => setIsLightMode(!isLightMode)}
          className="flex items-center justify-center p-2 rounded-xl bg-white/5 hover:bg-white/10 hover:text-white text-white/70 transition-all cursor-pointer border border-white/5"
          title={isLightMode ? "Switch to Dark Canvas" : "Switch to Light Canvas"}
        >
          {isLightMode ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>

      </div>
    </div>
  );
}

function VoicePlayButton({ base64Audio, isLightMode }: { base64Audio: string; isLightMode: boolean }) {
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const togglePlay = () => {
    if (!audioRef.current) {
      audioRef.current = new Audio(base64Audio);
      audioRef.current.onended = () => setPlaying(false);
    }

    if (playing) {
      audioRef.current.pause();
      setPlaying(false);
    } else {
      audioRef.current.play();
      setPlaying(true);
    }
  };

  return (
    <button
      onClick={togglePlay}
      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border transition-all cursor-pointer ${playing
          ? "bg-amber-500 border-amber-400 text-white"
          : isLightMode
            ? "bg-amber-500/10 border-amber-500/20 text-amber-600 hover:bg-amber-500/20"
            : "bg-amber-500/10 border-amber-500/30 text-amber-400 hover:bg-amber-500/20"
        }`}
    >
      {playing ? (
        <Pause className="w-3.5 h-3.5" />
      ) : (
        <Play className="w-3.5 h-3.5 ml-0.5" />
      )}
    </button>
  );
}

function IdeasTab({ project }: { project: Project }) {
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [loading, setLoading] = useState(false);
  const [addingToCol, setAddingToCol] = useState<string | null>(null);
  const [newIdeaText, setNewIdeaText] = useState('');
  const [aiResponse, setAiResponse] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  const addInputRef = useRef<HTMLTextAreaElement>(null);

  const fetchIdeas = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/ideas`);
      if (res.ok) setIdeas(await res.json());
    } catch { }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchIdeas(); }, [project.id]);

  useEffect(() => {
    if (addingToCol && addInputRef.current) {
      addInputRef.current.focus();
    }
  }, [addingToCol]);

  // Group ideas by status
  const ideasByStatus = ideas.reduce((acc: Record<string, Idea[]>, idea) => {
    const key = idea.status || 'raw';
    if (!acc[key]) acc[key] = [];
    acc[key].push(idea);
    return acc;
  }, {});

  // Optimistic update helper
  const updateIdeaLocal = (id: string, updates: Partial<Idea>) => {
    setIdeas(prev => prev.map(i => i.id === id ? { ...i, ...updates } : i));
  };

  // Handle status change (optimistic + API)
  const handleStatusChange = async (id: string, newStatus: string) => {
    updateIdeaLocal(id, { status: newStatus });
    try {
      await fetch(`/api/projects/${project.id}/ideas?ideaId=${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
    } catch { }
  };

  const handleDelete = async (id: string) => {
    // Optimistic
    setIdeas(prev => prev.filter(i => i.id !== id));
    try {
      await fetch(`/api/projects/${project.id}/ideas?ideaId=${id}`, { method: 'DELETE' });
    } catch { }
  };

  const submitNewIdea = async (status: string) => {
    const text = newIdeaText.trim();
    if (!text) { setAddingToCol(null); return; }

    // Optimistic temp card
    const tempId = `temp-${Date.now()}`;
    const tempIdea: Idea = {
      id: tempId,
      content: text,
      source: 'manual',
      status,
      starred: false,
      createdAt: new Date().toISOString(),
      projectId: project.id,
    };
    setIdeas(prev => [tempIdea, ...prev]);
    setNewIdeaText('');
    setAddingToCol(null);

    try {
      const res = await fetch(`/api/projects/${project.id}/ideas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: text, status }),
      });
      if (res.ok) {
        const saved = await res.json();
        setIdeas(prev => prev.map(i => i.id === tempId ? saved : i));
      } else {
        setIdeas(prev => prev.filter(i => i.id !== tempId));
      }
    } catch {
      setIdeas(prev => prev.filter(i => i.id !== tempId));
    }
  };

  // AI validation — streams from cockpit
  const askAI = async () => {
    const rawIdeas = ideas.filter(i => i.status === 'raw').map(i => i.content);
    if (rawIdeas.length === 0) {
      setAiResponse('No raw ideas to evaluate. Add some ideas to the Raw Ideas column first.');
      return;
    }
    setAiLoading(true);
    setAiResponse('');
    try {
      const res = await fetch('/api/cockpit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `I have these raw ideas for the project "${project.name}": ${rawIdeas.map((idea, i) => `${i + 1}. ${idea}`).join(' | ')}. Which one has the most potential and why? Consider: technical feasibility, user value, and how it fits with the project's current phase (${project.phase}). Be direct, pick one winner and explain in 3-4 sentences.`
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        setAiResponse(errData.error || "AI unavailable. Check AI Settings.");
        setAiLoading(false);
        return;
      }

      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const data = await res.json();
        setAiResponse(data.result || data.response || data.error || "No response.");
        setAiLoading(false);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let fullText = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        fullText += chunk;
        setAiResponse(fullText);
      }

      if (!fullText.trim()) {
        setAiResponse("AI provider returned an empty response.");
      }
    } catch (e) {
      setAiResponse('Failed to reach AI endpoint.');
    }
    setAiLoading(false);
  };

  if (loading) {
    return <div className="p-8 text-center text-xs text-white/30 animate-pulse">Loading ideas...</div>;
  }

  return (
    <div className="p-6 flex flex-col h-full overflow-hidden">
      {/* Header row */}
      <div className="flex items-center justify-between mb-4 flex-shrink-0">
        <div>
          <h2 className="text-sm font-semibold text-white/80">Ideas Board</h2>
          <p className="text-[10px] text-white/30 font-mono mt-0.5">{ideas.length} idea{ideas.length !== 1 ? 's' : ''} · click any card to edit</p>
        </div>
        <button
          onClick={askAI}
          disabled={aiLoading}
          className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-300 hover:bg-purple-500/20 hover:text-purple-200 transition-all cursor-pointer disabled:opacity-50"
        >
          {aiLoading ? (
            <>
              <RefreshCw className="w-3 h-3 animate-spin" />
              Thinking...
            </>
          ) : (
            <>
              <PlusCircle className="w-3 h-3" />
              Ask AI: what should I build next?
            </>
          )}
        </button>
      </div>

      {/* AI Response panel */}
      {aiResponse && (
        <div className="mb-4 flex-shrink-0 p-3 bg-purple-500/[0.06] border border-purple-500/20 rounded-xl relative">
          <div className="flex items-start gap-2">
            <span className="text-purple-400/60 text-[9px] font-mono uppercase tracking-wider mt-0.5 shrink-0">AI →</span>
            <p className="text-xs text-white/70 leading-relaxed">{aiResponse}</p>
          </div>
          <button
            onClick={() => setAiResponse('')}
            className="absolute top-2 right-2 text-white/20 hover:text-white/50 transition-colors cursor-pointer"
          >
            <AlertCircle className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* 2-column Kanban board */}
      <div className="grid grid-cols-2 gap-4 flex-1 min-h-0">
        {STATUS_COLS.map(col => {
          const colIdeas = ideasByStatus[col.id] || [];
          const isOver = dragOverCol === col.id;
          return (
            <div
              key={col.id}
              onDragOver={(e) => {
                e.preventDefault();
              }}
              onDragEnter={() => setDragOverCol(col.id)}
              onDragLeave={() => {
                if (dragOverCol === col.id) setDragOverCol(null);
              }}
              onDrop={(e) => {
                const ideaId = e.dataTransfer.getData("text/plain");
                if (ideaId) {
                  handleStatusChange(ideaId, col.id);
                }
                setDragOverCol(null);
              }}
              className={`flex flex-col border transition-all duration-200 rounded-xl overflow-hidden ${isOver
                  ? 'border-purple-500/50 bg-purple-500/[0.02] shadow-[0_0_15px_rgba(124,92,255,0.05)]'
                  : `${col.borderColor} bg-white/[0.01]`
                }`}
            >
              {/* Column header */}
              <div className="px-3 pt-3 pb-2 flex-shrink-0">
                <div className={`flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider ${col.color}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${col.dotColor} flex-shrink-0`} />
                  {col.label}
                  <span className="ml-auto opacity-50 font-mono">{colIdeas.length}</span>
                </div>
              </div>

              {/* Idea cards — scrollable */}
              <div className="flex flex-col gap-2 px-2 pb-2 flex-1 overflow-y-auto custom-scrollbar">
                {colIdeas.map(idea => (
                  <IdeaCard
                    key={idea.id}
                    idea={idea}
                    projectId={project.id}
                    onUpdate={(id, updates) => {
                      if (updates.status && updates.status !== idea.status) {
                        handleStatusChange(id, updates.status);
                      } else {
                        updateIdeaLocal(id, updates);
                      }
                    }}
                    onDelete={handleDelete}
                  />
                ))}

                {/* Inline add input */}
                {addingToCol === col.id && (
                  <div className="bg-white/[0.04] border border-white/10 rounded-lg p-2">
                    <textarea
                      ref={addInputRef}
                      autoFocus
                      value={newIdeaText}
                      onChange={e => setNewIdeaText(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitNewIdea(col.id); }
                        if (e.key === 'Escape') { setAddingToCol(null); setNewIdeaText(''); }
                      }}
                      onBlur={() => submitNewIdea(col.id)}
                      placeholder="Type an idea and press Enter..."
                      className="w-full bg-transparent text-xs text-white/80 resize-none outline-none leading-relaxed placeholder:text-white/20"
                      rows={2}
                    />
                    <div className="flex items-center gap-1 mt-1">
                      <button
                        onMouseDown={e => { e.preventDefault(); submitNewIdea(col.id); }}
                        className="text-[9px] px-2 py-0.5 rounded bg-white/10 text-white/60 hover:bg-white/15 transition-colors cursor-pointer"
                      >
                        Add
                      </button>
                      <button
                        onMouseDown={e => { e.preventDefault(); setAddingToCol(null); setNewIdeaText(''); }}
                        className="text-[9px] px-2 py-0.5 rounded text-white/25 hover:text-white/50 transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Column footer — add button */}
              <div className="px-3 py-2 flex-shrink-0 border-t border-white/[0.04]">
                <button
                  onClick={() => { setAddingToCol(col.id); setNewIdeaText(''); }}
                  className={`w-full text-left text-[11px] transition-colors cursor-pointer ${col.color} hover:opacity-80`}
                >
                  + add idea
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── 3. Media Vault Tab ──
interface MediaItem {
  id: string;
  type: string;
  url: string;
  thumbnailUrl?: string | null;
  title?: string | null;
  description?: string | null;
  mimeType?: string | null;
  sizeBytes?: number | null;
  createdAt: string;
}

const MEDIA_FILTERS = ['all', 'image', 'link_preview'] as const;

function MediaVaultTab({ project }: { project: Project }) {
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLoading, setLinkLoading] = useState(false);
  const [filter, setFilter] = useState<string>('all');
  const [lightboxItem, setLightboxItem] = useState<MediaItem | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchMedia = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/media`);
      if (res.ok) setMedia(await res.json());
    } catch { }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchMedia(); }, [project.id]);

  // ── ESC closes lightbox ──
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && lightboxItem) {
        e.stopPropagation();
        setLightboxItem(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightboxItem]);

  // ── File upload handler ──
  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const customTitle = window.prompt("Enter a label/name for this image:", files[0].name.replace(/\.[^/.]+$/, ""));
    if (customTitle === null) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploading(true);

    const formData = new FormData();
    Array.from(files).forEach(f => formData.append('files', f));
    formData.append('type', 'image');
    if (customTitle.trim()) {
      formData.append('title', customTitle.trim());
    }

    try {
      const res = await fetch(`/api/projects/${project.id}/media`, {
        method: 'POST',
        body: formData,
      });
      if (res.ok) {
        const data = await res.json();
        const items = Array.isArray(data) ? data : [data];
        setMedia(prev => [...items, ...prev]);
      }
    } catch { }
    finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // ── Link preview handler ──
  const handleLinkPreview = async (url: string) => {
    if (!url.trim()) return;
    let fullUrl = url.trim();
    if (!fullUrl.startsWith('http')) fullUrl = 'https://' + fullUrl;

    setLinkLoading(true);
    setLinkUrl('');

    // Optimistic temp card
    const tempId = `temp-link-${Date.now()}`;
    const tempItem: MediaItem = {
      id: tempId, type: 'link_preview', url: fullUrl,
      title: 'Fetching preview...', createdAt: new Date().toISOString(),
    };
    setMedia(prev => [tempItem, ...prev]);

    try {
      const res = await fetch(`/api/projects/${project.id}/media`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'link_preview', url: fullUrl }),
      });
      if (res.ok) {
        const saved = await res.json();
        setMedia(prev => prev.map(m => m.id === tempId ? saved : m));
      } else {
        setMedia(prev => prev.filter(m => m.id !== tempId));
      }
    } catch {
      setMedia(prev => prev.filter(m => m.id !== tempId));
    }
    setLinkLoading(false);
  };

  // ── Delete media ──
  const deleteMedia = async (mediaId: string) => {
    setMedia(prev => prev.filter(m => m.id !== mediaId));
    if (lightboxItem?.id === mediaId) setLightboxItem(null);
    try {
      await fetch(`/api/projects/${project.id}/media?mediaId=${mediaId}`, { method: 'DELETE' });
    } catch { }
  };

  // ── Filter logic ──
  const filteredItems = filter === 'all' ? media : media.filter(m => m.type === filter);

  // ── Determine if URL is renderable as image ──
  const isImageUrl = (url: string) =>
    url.startsWith('/uploads/') || /\.(jpg|jpeg|png|gif|webp|svg|bmp|avif)(\?|$)/i.test(url) || url.startsWith('http');

  if (loading) {
    return <div className="p-8 text-center text-xs text-white/30 animate-pulse">Loading media...</div>;
  }

  return (
    <div className="p-6 overflow-y-auto h-full custom-scrollbar">
      {/* Upload toolbar */}
      <div className="flex items-center gap-3 mb-4">
        <label className={`flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-lg bg-white/[0.06] border border-white/10 text-white/60 hover:bg-white/10 hover:text-white/80 transition-all cursor-pointer ${uploading ? 'opacity-50 pointer-events-none' : ''}`}>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={handleUpload}
          />
          {uploading ? (
            <><RefreshCw className="w-3 h-3 animate-spin" /> Uploading...</>
          ) : (
            <>
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-3.5 h-3.5"><path d="M8 12V3M4 7l4-4 4 4" /><path d="M2 14h12" /></svg>
              Upload images
            </>
          )}
        </label>

        <div className="flex-1 flex items-center gap-2">
          <input
            value={linkUrl}
            onChange={e => setLinkUrl(e.target.value)}
            placeholder="Paste a URL to save a link preview..."
            className="flex-1 h-8 bg-black/40 border border-white/10 rounded-lg text-xs text-white px-3 focus:outline-none focus:ring-1 focus:ring-purple-500/30 placeholder:text-white/20 transition-colors"
            onKeyDown={e => { if (e.key === 'Enter') handleLinkPreview(linkUrl); }}
            disabled={linkLoading}
          />
          {linkUrl && (
            <button
              onClick={() => handleLinkPreview(linkUrl)}
              disabled={linkLoading}
              className="text-[10px] px-2 py-1 bg-purple-500/10 border border-purple-500/20 text-purple-300 rounded-md hover:bg-purple-500/20 transition-colors cursor-pointer disabled:opacity-50"
            >
              {linkLoading ? '...' : 'Preview'}
            </button>
          )}
        </div>

        <span className="text-[10px] text-white/20 font-mono shrink-0">{media.length} items</span>
      </div>

      <div className="mb-4 p-2.5 rounded-lg bg-amber-500/5 border border-amber-500/10 flex items-center gap-2 text-[10px] text-amber-400/80 leading-normal select-none">
        <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-500" />
        <span>
          All uploaded images and media will be saved in the local storage of the browser, not in the app databases.
        </span>
      </div>

      {/* Filter pills */}
      <div className="flex gap-1.5 mb-5">
        {MEDIA_FILTERS.map(t => (
          <button
            key={t}
            onClick={() => setFilter(t)}
            className={`text-[10px] px-2.5 py-1 rounded-full transition-all cursor-pointer font-medium ${filter === t
              ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
              : 'text-white/30 hover:text-white/50 border border-transparent hover:border-white/10'
              }`}
          >
            {t === 'all' ? 'All' : t === 'link_preview' ? 'Link Preview' : t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {/* Masonry grid */}
      {filteredItems.length === 0 ? (
        <div className="text-center py-16">
          <Image className="w-10 h-10 text-white/10 mx-auto mb-3" />
          <div className="text-white/25 text-sm font-medium">No media yet</div>
          <div className="text-white/15 text-[11px] mt-1">Upload screenshots, sketches, or paste a URL</div>
        </div>
      ) : (
        <div style={{ columns: '3 220px', gap: '12px' }}>
          {filteredItems.map(item => (
            <div
              key={item.id}
              style={{ breakInside: 'avoid', marginBottom: '12px' }}
              className="group relative rounded-xl overflow-hidden border border-white/[0.06] bg-white/[0.02] cursor-pointer hover:border-white/10 transition-colors"
              onClick={() => setLightboxItem(item)}
            >
              {item.type === 'link_preview' ? (
                // ── Link preview card ──
                <div className="p-3 space-y-2">
                  {item.thumbnailUrl && (
                    <img
                      src={item.thumbnailUrl}
                      className="w-full rounded-lg object-cover max-h-36"
                      loading="lazy"
                      onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }}
                    />
                  )}
                  <div className="text-xs font-semibold text-white/70 leading-tight line-clamp-2">{item.title || 'Untitled'}</div>
                  <div className="text-[9px] text-white/25 font-mono truncate">{item.url.replace(/^https?:\/\//, '')}</div>
                  {item.description && (
                    <p className="text-[11px] text-white/40 leading-relaxed line-clamp-3">{item.description}</p>
                  )}
                  <Badge variant="outline" className="text-[8px] uppercase text-purple-400/60 border-purple-500/20 bg-purple-500/5 font-mono tracking-wider">
                    link preview
                  </Badge>
                </div>
              ) : (
                // ── Image card ──
                <>
                  {isImageUrl(item.url) ? (
                    <img
                      src={item.url}
                      className="w-full object-cover"
                      loading="lazy"
                      onError={e => {
                        (e.target as HTMLImageElement).style.display = 'none';
                        const parent = (e.target as HTMLImageElement).parentElement;
                        if (parent) {
                          const placeholder = document.createElement('div');
                          placeholder.className = 'w-full h-32 flex items-center justify-center bg-black/30';
                          placeholder.innerHTML = '<span class="text-white/15 text-xs">Image unavailable</span>';
                          parent.insertBefore(placeholder, e.target as HTMLImageElement);
                        }
                      }}
                    />
                  ) : (
                    <div className="w-full h-32 flex items-center justify-center bg-black/30">
                      <Image className="w-8 h-8 text-white/10" />
                    </div>
                  )}
                  {/* Type badge */}
                  <Badge variant="secondary" className="absolute top-2 left-2 text-[8px] uppercase bg-black/75 text-white/60 border border-white/10 backdrop-blur-sm font-mono tracking-wider">
                    {item.type}
                  </Badge>
                  {/* Title bar */}
                  {item.title && (
                    <div className="p-2 bg-[#0c0c10] border-t border-white/[0.04]">
                      <span className="text-[10px] text-white/50 truncate block">{item.title}</span>
                    </div>
                  )}
                </>
              )}

              {/* Hover overlay */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-3">
                <div className="flex items-center justify-between w-full">
                  <span className="text-[10px] text-white/50 font-mono">{item.type}</span>
                  <button
                    onClick={e => { e.stopPropagation(); deleteMedia(item.id); }}
                    className="w-6 h-6 flex items-center justify-center rounded-md bg-black/60 text-white/50 hover:text-red-400 hover:bg-red-500/20 transition-colors cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Lightbox ── */}
      {lightboxItem && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 backdrop-blur-sm flex items-center justify-center cursor-zoom-out select-none"
          onClick={() => setLightboxItem(null)}
        >
          <div className="relative max-w-[92vw] max-h-[90vh]" onClick={e => e.stopPropagation()}>
            {lightboxItem.type === 'link_preview' ? (
              <div className="bg-[#121217] border border-white/10 rounded-xl p-6 max-w-md space-y-3">
                {lightboxItem.thumbnailUrl && (
                  <img src={lightboxItem.thumbnailUrl} className="w-full rounded-lg object-cover max-h-56" />
                )}
                <h3 className="text-sm font-semibold text-white">{lightboxItem.title || 'Untitled'}</h3>
                <a href={lightboxItem.url} target="_blank" className="text-[11px] text-purple-400 hover:underline font-mono block truncate">{lightboxItem.url}</a>
                {lightboxItem.description && (
                  <p className="text-xs text-white/50 leading-relaxed">{lightboxItem.description}</p>
                )}
              </div>
            ) : (
              <img
                src={lightboxItem.url}
                className="max-w-[90vw] max-h-[85vh] object-contain rounded-lg shadow-2xl"
              />
            )}
            {lightboxItem.title && lightboxItem.type !== 'link_preview' && (
              <div className="absolute -bottom-8 left-0 right-0 text-center">
                <span className="text-xs text-white/40">{lightboxItem.title}</span>
              </div>
            )}
          </div>
          <button
            onClick={() => setLightboxItem(null)}
            className="absolute top-6 right-6 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white/60 hover:text-white flex items-center justify-center transition-colors cursor-pointer text-lg"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}

// ── 5. Project Tasks Tab ──
// Imported from ./ProjectTasksTab

// ─────────────────────────────────────────────
// Main Overlay Component
// ─────────────────────────────────────────────

const PRIORITY_BADGES = {
  critical: { label: "Critical", color: "text-red-400 bg-red-400/10 border-red-500/20" },
  high: { label: "High", color: "text-orange-400 bg-orange-400/10 border-orange-500/20" },
  medium: { label: "Medium", color: "text-yellow-400 bg-yellow-400/10 border-yellow-500/20" },
  low: { label: "Low", color: "text-zinc-400 bg-zinc-400/10 border-zinc-500/20" },
};

const TYPE_BADGES = {
  code: { label: "Code", color: "text-blue-400 bg-blue-400/10 border-blue-500/20", icon: Code2 },
  idea: { label: "Idea", color: "text-amber-400 bg-amber-400/10 border-amber-500/20", icon: Lightbulb },
  research: { label: "Research", color: "text-indigo-400 bg-indigo-400/10 border-indigo-500/20", icon: BookOpen },
  experiment: { label: "Experiment", color: "text-amber-400 bg-amber-400/10 border-amber-500/20", icon: FlaskConical },
};

function ProjectIcon({ project, className = "w-3.5 h-3.5", isLarge = false }: { project: Project; className?: string; isLarge?: boolean }) {
  const [imgError, setImgError] = useState(false);
  const [imgSrc, setImgSrc] = useState<string | null>(null);

  useEffect(() => {
    let domain = "";
    if (project.liveUrl) {
      try {
        const cleanUrl = project.liveUrl.startsWith('http') ? project.liveUrl : `https://${project.liveUrl}`;
        domain = new URL(cleanUrl).hostname;
      } catch {
        const match = project.liveUrl.match(/(?:https?:\/\/)?([^/]+)/);
        if (match) domain = match[1];
      }
    } else if (project.githubUrl) {
      try {
        const cleanUrl = project.githubUrl.startsWith('http') ? project.githubUrl : `https://${project.githubUrl}`;
        domain = new URL(cleanUrl).hostname;
      } catch {
        const match = project.githubUrl.match(/(?:https?:\/\/)?([^/]+)/);
        if (match) domain = match[1];
      }
    }

    if (domain) {
      setImgSrc(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`);
    } else {
      setImgSrc(null);
    }
    setImgError(false);
  }, [project.liveUrl, project.githubUrl]);

  const handleImageError = () => {
    setImgError(true);
  };

  if (imgSrc && !imgError) {
    return (
      <img
        src={imgSrc}
        alt=""
        onError={handleImageError}
        className={`${className} rounded shrink-0 object-contain bg-white/5 p-0.5`}
      />
    );
  }

  if (isLarge) {
    return (
      <div className={`${className} flex items-center justify-center text-amber-400/85 font-bold font-mono bg-amber-500/10 border border-amber-500/20 rounded-lg`}>
        {project.name[0].toUpperCase()}
      </div>
    );
  }

  const badge = TYPE_BADGES[project.type as keyof typeof TYPE_BADGES] || TYPE_BADGES.code;
  const IconComponent = badge.icon;
  return <IconComponent className={`${className} text-amber-400 shrink-0`} />;
}

const getPriorityBadge = (priority: string) => {
  const cfg = PRIORITY_BADGES[priority as keyof typeof PRIORITY_BADGES] || PRIORITY_BADGES.medium;
  return (
    <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium border ${cfg.color}`}>
      {cfg.label}
    </span>
  );
};

const getTypeBadge = (type: string) => {
  const cfg = TYPE_BADGES[type as keyof typeof TYPE_BADGES] || TYPE_BADGES.code;
  return (
    <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium border flex items-center gap-1 ${cfg.color}`}>
      {cfg.label}
    </span>
  );
};

// ─────────────────────────────────────────────
// Project Form Modal (Create / Edit)
// ─────────────────────────────────────────────
interface ProjectFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectToEdit?: Project | null;
  defaultPhase?: "launched" | "in_development" | "sketching" | "idea";
  onSaveSuccess?: (project: Project) => void;
}

function ProjectFormModal({ isOpen, onClose, projectToEdit, defaultPhase, onSaveSuccess }: ProjectFormModalProps) {
  const { projects, addProject, updateProject, deleteProject } = useProjectStore();
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Form state
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [phase, setPhaseState] = useState<"launched" | "in_development" | "sketching" | "idea">("idea");
  const [type, setType] = useState<"code" | "idea" | "research" | "experiment">("code");
  const [priority, setPriority] = useState<"critical" | "high" | "medium" | "low">("medium");
  const [pinned, setPinned] = useState(false);
  const [githubUrl, setGithubUrl] = useState("");
  const [liveUrl, setLiveUrl] = useState("");
  const [folderPath, setFolderPath] = useState("");
  const [autoFilling, setAutoFilling] = useState(false);
  const [autoFillPreview, setAutoFillPreview] = useState<{
    faviconUrl?: string | null;
    ogImageUrl?: string | null;
    techStack?: string[];
  } | null>(null);

  // Idea fields
  const [confidenceLevel, setConfidenceLevel] = useState<number>(3);
  const [effortEstimate, setEffortEstimate] = useState<string>("m");
  const [potentialImpact, setPotentialImpact] = useState<string>("medium");
  const [stage, setStage] = useState<string>("concept");

  // Local scan and Tab state
  const [localScanning, setLocalScanning] = useState(false);
  const [localPathInput, setLocalPathInput] = useState("");
  const [localScanStep, setLocalScanStep] = useState<"pick" | "confirm">("pick");
  const [activeFormTab, setActiveFormTab] = useState<"manual" | "github" | "local">("manual");
  const [githubRepos, setGithubRepos] = useState<any[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [repoSearch, setRepoSearch] = useState("");
  const [selectedRepo, setSelectedRepo] = useState<any | null>(null);

  // Initialize form when opening/editing
  useEffect(() => {
    if (isOpen) {
      if (projectToEdit) {
        setName(projectToEdit.name || "");
        setDescription(projectToEdit.description || "");
        setPhaseState((projectToEdit.phase as any) || "idea");
        setType(projectToEdit.type || "code");
        setPriority(projectToEdit.priority || "medium");
        setPinned(projectToEdit.pinned || false);
        setGithubUrl(projectToEdit.githubUrl || "");
        setLiveUrl(projectToEdit.liveUrl || "");
        setFolderPath(projectToEdit.folderPath || "");
        setConfidenceLevel(projectToEdit.confidenceLevel || 3);
        setEffortEstimate(projectToEdit.effortEstimate || "m");
        setPotentialImpact(projectToEdit.potentialImpact || "medium");
        setStage(projectToEdit.stage || "concept");
        setActiveFormTab("manual");
      } else {
        setName("");
        setDescription("");
        const startPhase = defaultPhase || (useProjectOSStore.getState().activePhase as any) || "idea";
        setPhaseState(startPhase);
        setType(startPhase === "idea" ? "idea" : "code");
        setPriority("medium");
        setPinned(false);
        setGithubUrl("");
        setLiveUrl("");
        setFolderPath("");
        setConfidenceLevel(3);
        setEffortEstimate("m");
        setPotentialImpact("medium");
        setStage("concept");
        setActiveFormTab("manual");
        setSelectedRepo(null);
        setLocalPathInput("");
        setLocalScanStep("pick");
        setAutoFillPreview(null);
      }
    }
  }, [isOpen, projectToEdit, defaultPhase]);

  const handleAutoFillFromUrl = async () => {
    if (!githubUrl.trim() && !liveUrl.trim()) return;
    setAutoFilling(true);
    try {
      const res = await fetch("/api/projects/preview-metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          githubUrl: githubUrl.trim() || undefined,
          liveUrl: liveUrl.trim() || undefined,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (!name.trim() && data.name) setName(data.name);
        if (!description.trim() && data.description) setDescription(data.description);
        if (!liveUrl.trim() && data.liveUrl) setLiveUrl(data.liveUrl);
        setAutoFillPreview({
          faviconUrl: data.faviconUrl || null,
          ogImageUrl: data.ogImageUrl || null,
          techStack: Array.isArray(data.techStack) ? data.techStack : [],
        });
      }
    } finally {
      setAutoFilling(false);
    }
  };

  // Fetch GitHub repos
  const fetchRepos = async () => {
    setReposLoading(true);
    try {
      const username = localStorage.getItem("GITHUB_USERNAME") || "";
      const res = await fetch(username ? `/api/github?username=${encodeURIComponent(username)}` : `/api/github`);
      if (!res.ok) throw new Error("Failed to load GitHub repositories");
      const data = await res.json();
      setGithubRepos(data.repos || data || []);
    } catch (err: any) {
      console.error(err);
    } finally {
      setReposLoading(false);
    }
  };

  useEffect(() => {
    if (activeFormTab === "github" && githubRepos.length === 0 && isOpen) {
      fetchRepos();
    }
  }, [activeFormTab, isOpen]);

  // Hook up phase changes to dynamically set type
  const handlePhaseChange = (newPhase: typeof phase) => {
    setPhaseState(newPhase);
    setType(newPhase === "idea" ? "idea" : "code");
    if (newPhase === "idea" && !projectToEdit) {
      setActiveFormTab("manual");
      setName("");
      setDescription("");
      setGithubUrl("");
      setFolderPath("");
      setSelectedRepo(null);
    }
  };

  // Browse folder — two strategies:
  // 1. Chrome/Edge: use browser's showDirectoryPicker() API (gets folder name only, user confirms path)
  // 2. Brave/Firefox/other: call agent's pick-and-scan-folder which runs the native Windows folder
  //    picker dialog on the user's local machine via the Wakeup agent (PowerShell FolderBrowserDialog).
  //    This works because ClientBootstrap routes /api/machine/* directly to local.wakeup.com:3131.
  const handleBrowseFolder = async () => {
    // --- Strategy 1: Browser File System Access API (Chrome/Edge) ---
    if (typeof window !== "undefined" && "showDirectoryPicker" in window) {
      try {
        const dirHandle = await (window as any).showDirectoryPicker({ mode: "read" });
        const folderName = dirHandle.name;
        const savedWorkspace = localStorage.getItem("WAKEUP_WORKSPACE") || "";
        let basePath = "C:\\Projects";
        if (savedWorkspace) {
          const sep = savedWorkspace.includes("\\") ? "\\" : "/";
          const parts = savedWorkspace.split(sep);
          parts.pop();
          basePath = parts.join(sep);
        }
        setLocalPathInput(`${basePath}\\${folderName}`);
        setFolderPath(`${basePath}\\${folderName}`);
        return;
      } catch (err: any) {
        if (err?.name === "AbortError") return; // user cancelled — do nothing
        // If showDirectoryPicker is present but blocked (e.g. Brave shields), fall through to agent picker
        console.warn("showDirectoryPicker failed, falling back to agent picker:", err);
      }
    }

    // --- Strategy 2: Paired machine native folder picker ---
    setLocalScanning(true);
    try {
      const res = await machineConnection.pickAndScanFolder();
      if (!res.ok) {
        if (res.status === 503) {
          alert("No online Wakeup Companion connected. Launch Wakeup Companion on your Windows machine and ensure it is paired.");
          return;
        }
        throw new Error(res.error || "Folder picker failed");
      }
      if (res.cancelled || !res.data) return;

      const data = res.data;
      if (data.name) setName(data.name);
      if (data.description) setDescription(data.description);
      setFolderPath(data.folderPath || "");
      setLocalPathInput(data.folderPath || "");
      if (data.githubUrl) setGithubUrl(data.githubUrl);
      setType("code");
      setLocalScanStep("confirm");

      if (data.folderPath) {
        await machineConnection.registerWorkspace(data.folderPath).catch(() => {});
      }
    } catch (e: any) {
      alert(`Folder picker failed: ${e.message}`);
    } finally {
      setLocalScanning(false);
    }
  };

  const handleScanLocal = async () => {
    const targetPath = localPathInput.trim();
    if (!targetPath) return;
    setLocalScanning(true);
    try {
      const reg = await machineConnection.registerWorkspace(targetPath);
      if (!reg.ok) {
        throw new Error(reg.error || "Workspace path could not be registered");
      }

      const res = await machineConnection.scanWorkspace(reg.path || targetPath);
      if (!res.ok) {
        throw new Error(res.error || "Scan failed");
      }

      const data = res.data;
      if (data.name) setName(data.name);
      if (data.description) setDescription(data.description);
      setFolderPath(data.folderPath || reg.path || targetPath);
      if (data.githubUrl) setGithubUrl(data.githubUrl);
      setType("code");
      setLocalScanStep("confirm");
    } catch (e: any) {
      const msg = e.message || "Unknown error";
      if (msg.includes("offline") || msg.includes("503") || msg.includes("Companion")) {
        alert("No online Wakeup Companion connected. Launch Wakeup Companion on your Windows machine.");
      } else {
        alert(`Scan failed: ${msg}`);
      }
    } finally {
      setLocalScanning(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      alert("Project name is required.");
      return;
    }

    if (projectToEdit) {
      const payload: Partial<Project> = {
        name: name.trim(),
        description: description.trim(),
        phase,
        workspace: phase === "launched" || phase === "in_development" ? "main" : "incubation",
        type,
        priority,
        pinned,
        githubUrl: githubUrl.trim() || undefined,
        liveUrl: liveUrl.trim() || undefined,
        folderPath: folderPath.trim() || undefined,
        faviconUrl: autoFillPreview?.faviconUrl || undefined,
        ogImageUrl: autoFillPreview?.ogImageUrl || undefined,
        techStack: autoFillPreview?.techStack && autoFillPreview.techStack.length > 0 ? autoFillPreview.techStack : undefined,
        confidenceLevel: type === "idea" ? confidenceLevel : undefined,
        effortEstimate: type === "idea" ? effortEstimate : undefined,
        potentialImpact: type === "idea" ? potentialImpact : undefined,
        stage: type === "idea" ? stage : undefined,
      };

      try {
        await updateProject(projectToEdit.id, payload);
        onClose();
      } catch (err: any) {
        alert(`Failed to save project: ${err.message}`);
      }
    } else {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        phase,
        workspace: (phase === "launched" || phase === "in_development" ? "main" : "incubation") as any,
        type,
        priority,
        pinned,
        status: "active" as const,
        tags: [] as string[],
        githubUrl: githubUrl.trim() || undefined,
        liveUrl: liveUrl.trim() || undefined,
        folderPath: folderPath.trim() || undefined,
        faviconUrl: autoFillPreview?.faviconUrl || undefined,
        ogImageUrl: autoFillPreview?.ogImageUrl || undefined,
        techStack: autoFillPreview?.techStack && autoFillPreview.techStack.length > 0 ? autoFillPreview.techStack : undefined,
        confidenceLevel: type === "idea" ? confidenceLevel : undefined,
        effortEstimate: type === "idea" ? effortEstimate : undefined,
        potentialImpact: type === "idea" ? potentialImpact : undefined,
        stage: type === "idea" ? stage : undefined,
      };

      try {
        const saved = await addProject(payload);
        if (saved && onSaveSuccess) {
          onSaveSuccess(saved);
        }
        onClose();
      } catch (err: any) {
        alert(`Failed to save project: ${err.message}`);
      }
    }
  };

  if (!isOpen) return null;

  const filteredRepos = githubRepos.filter(repo =>
    repo.name.toLowerCase().includes(repoSearch.toLowerCase()) ||
    (repo.description && repo.description.toLowerCase().includes(repoSearch.toLowerCase()))
  );

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm select-none">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-2xl bg-surface-1 border border-white/[0.08] rounded-xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">
            {projectToEdit ? `Configure ${projectToEdit.name}` : "Create New Project"}
          </h2>
          <button onClick={onClose} className="text-white/40 hover:text-white/70 transition-colors cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Selection (only if not editing) */}
        {!projectToEdit && phase !== "idea" && (
          <div className="flex border-b border-white/[0.06] bg-black/20 flex-shrink-0">
            {(["manual", "github", "local"] as const).map(tab => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setActiveFormTab(tab);
                  // Reset temporary inputs
                  setName("");
                  setDescription("");
                  setGithubUrl("");
                  setFolderPath("");
                  setSelectedRepo(null);
                }}
                className={`flex-1 py-2.5 text-xs font-semibold border-b-2 -mb-px transition-all cursor-pointer capitalize flex items-center justify-center gap-1.5
                  ${activeFormTab === tab
                    ? "text-amber-300 border-amber-500 bg-white/[0.02] font-bold"
                    : "text-white/40 border-transparent hover:text-white/60 hover:bg-white/[0.01]"
                  }`}
              >
                {tab === "manual" && <Settings className="w-3.5 h-3.5" />}
                {tab === "github" && <GitBranch className="w-3.5 h-3.5" />}
                {tab === "local" && <FolderOpen className="w-3.5 h-3.5" />}
                {tab === "manual" ? "Manual Details" : tab === "github" ? "GitHub Import" : "Local Folder"}
              </button>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5 scrollbar-thin">
          <form onSubmit={handleSave} className="space-y-4">

            {/* MANUAL DETAILS TAB */}
            {(projectToEdit || activeFormTab === "manual") && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] uppercase tracking-wider text-white/30 font-bold block mb-1">Project Name</label>
                    <input
                      type="text"
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="My SaaS App"
                      className="w-full h-8 bg-black/40 border border-white/10 rounded-lg text-xs text-white px-3 focus:outline-none focus:ring-1 focus:ring-amber-500/30 placeholder:text-white/20"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase tracking-wider text-white/30 font-bold block mb-1">Project Phase</label>
                    <select
                      value={phase}
                      onChange={e => handlePhaseChange(e.target.value as any)}
                      className="w-full h-8 bg-black/40 border border-white/10 rounded-lg text-[11px] text-white px-3 focus:outline-none focus:ring-1 focus:ring-amber-500/30 font-semibold"
                    >
                      <option value="idea">Idea Phase</option>
                      <option value="sketching">Sketching</option>
                      <option value="in_development">In Development</option>
                      <option value="launched">Launched</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[10px] uppercase tracking-wider text-white/30 font-bold block mb-1">Description</label>
                  <textarea
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                    placeholder="Tell Wakeup what this project is about..."
                    className="w-full bg-black/40 border border-white/10 rounded-lg text-xs text-white p-3 focus:outline-none focus:ring-1 focus:ring-amber-500/30 placeholder:text-white/20 h-16 resize-none"
                  />
                </div>



                {/* Idea-specific fields removed */}

                {/* Integrations URLs */}
                {phase !== "idea" && (
                  <div className="space-y-3 pt-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase tracking-wider text-white/30 font-semibold">
                        Repository & Live Product URLs
                      </span>
                      <button
                        type="button"
                        onClick={handleAutoFillFromUrl}
                        disabled={autoFilling || (!githubUrl.trim() && !liveUrl.trim())}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-purple-500/15 border border-purple-500/25 text-[10px] font-medium text-purple-300 hover:bg-purple-500/25 disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        <Sparkles className={`w-3 h-3 ${autoFilling ? "animate-pulse" : ""}`} />
                        {autoFilling ? "Fetching metadata..." : "Auto-Fill from URL"}
                      </button>
                    </div>
                    <div>
                      <label className="text-[10px] uppercase tracking-wider text-white/30 block mb-1">GitHub Repo URL (Optional)</label>
                      <input
                        type="text"
                        value={githubUrl}
                        onChange={e => setGithubUrl(e.target.value)}
                        placeholder="https://github.com/username/project"
                        className="w-full h-8 bg-black/40 border border-white/10 rounded-lg text-xs text-white px-3 focus:outline-none focus:ring-1 focus:ring-amber-500/30 placeholder:text-white/25 font-mono"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="text-[10px] uppercase tracking-wider text-white/30 block mb-1">Production URL (Optional)</label>
                        <input
                          type="text"
                          value={liveUrl}
                          onChange={e => setLiveUrl(e.target.value)}
                          placeholder="https://project.vercel.app"
                          className="w-full h-8 bg-black/40 border border-white/10 rounded-lg text-xs text-white px-3 focus:outline-none focus:ring-1 focus:ring-amber-500/30 placeholder:text-white/25 font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] uppercase tracking-wider text-white/30 block mb-1">Local Directory Path (Optional)</label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={folderPath}
                            onChange={e => setFolderPath(e.target.value)}
                            placeholder="C:/Users/name/Projects/app"
                            className="flex-1 h-8 bg-black/40 border border-white/10 rounded-lg text-xs text-white px-3 focus:outline-none focus:ring-1 focus:ring-amber-500/30 placeholder:text-white/25 font-mono"
                          />
                          <button
                            type="button"
                            onClick={handleBrowseFolder}
                            disabled={localScanning}
                            className="px-3 h-8 text-[11px] font-semibold rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 hover:bg-amber-500/20 hover:text-amber-300 disabled:opacity-50 disabled:pointer-events-none transition-colors cursor-pointer"
                          >
                            Browse
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* GITHUB IMPORT TAB */}
            {!projectToEdit && activeFormTab === "github" && (
              <div className="space-y-4">
                <div className="space-y-2">
                  {/* Search Repository */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-white/30 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={repoSearch}
                      onChange={e => setRepoSearch(e.target.value)}
                      placeholder="Search GitHub repositories..."
                      className="w-full h-9 bg-black/40 border border-white/10 rounded-lg text-xs text-white pl-9 pr-3 focus:outline-none focus:ring-1 focus:ring-purple-500/30 placeholder:text-white/20"
                    />
                  </div>

                  {reposLoading ? (
                    <div className="py-12 text-center text-xs text-white/40 flex flex-col items-center justify-center gap-2">
                      <div className="w-5 h-5 border-2 border-purple-500 border-t-transparent rounded-full animate-spin" />
                      <span>Loading repositories...</span>
                    </div>
                  ) : filteredRepos.length === 0 ? (
                    <div className="py-8 text-center text-xs text-white/30 italic border border-dashed border-white/5 rounded-lg">
                      No repositories found. Ensure GITHUB_USERNAME is configured in widgets panel.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-1.5 max-h-[30vh] overflow-y-auto pr-1">
                      {filteredRepos.map(repo => {
                        const isSelected = selectedRepo?.id === repo.id;
                        const isAlreadyAdded = projects.some(p =>
                          (p.githubUrl && (p.githubUrl.toLowerCase() === repo.html_url.toLowerCase() || p.githubUrl.toLowerCase() === `${repo.html_url}.git`.toLowerCase())) ||
                          p.name.toLowerCase() === repo.name.toLowerCase()
                        );
                        return (
                          <button
                            key={repo.id}
                            type="button"
                            disabled={isAlreadyAdded}
                            onClick={() => {
                              if (isAlreadyAdded) return;
                              setSelectedRepo(repo);
                              setName(repo.name);
                              setDescription(repo.description || "");
                              setGithubUrl(repo.html_url);
                              setType("code");
                            }}
                            className={`w-full text-left p-3 rounded-lg border transition-all flex flex-col gap-1 ${isAlreadyAdded
                                ? "bg-white/[0.01] border-white/[0.03] text-white/20 cursor-not-allowed opacity-50"
                                : isSelected
                                  ? "bg-purple-500/10 border-purple-500/40 text-purple-300 font-medium cursor-pointer"
                                  : "bg-white/[0.01] border-white/[0.05] hover:bg-white/[0.03] text-white/70 cursor-pointer"
                              }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold">{repo.name}</span>
                              <div className="flex items-center gap-1.5">
                                {isAlreadyAdded && (
                                  <span className="text-[9px] bg-white/5 border border-white/10 px-1.5 py-0.5 rounded text-white/45 font-mono">Already Added</span>
                                )}
                                {repo.language && (
                                  <span className="text-[9px] bg-white/5 px-1.5 py-0.5 rounded text-white/50">{repo.language}</span>
                                )}
                              </div>
                            </div>
                            {repo.description && (
                              <p className="text-[10px] text-white/45 line-clamp-1">{repo.description}</p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {selectedRepo && (
                  <div className="p-4 bg-white/[0.01] border border-white/5 rounded-xl space-y-4 mt-2">
                    <div>
                      <label className="text-[9px] uppercase tracking-wider text-white/30 font-bold block mb-1">Selected Repository</label>
                      <div className="text-[11px] font-mono text-purple-300 truncate bg-black/30 p-2 rounded border border-white/5 select-all">
                        {selectedRepo.owner?.login || selectedRepo.owner}/{selectedRepo.name}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="text-[10px] uppercase tracking-wider text-white/30 font-bold block mb-1">Project Name</label>
                        <input
                          type="text"
                          value={name}
                          onChange={e => setName(e.target.value)}
                          className="w-full h-8 bg-black/40 border border-white/10 rounded-lg text-xs text-white px-3 focus:outline-none"
                          required
                        />
                      </div>
                      <div>
                        <label className="text-[10px] uppercase tracking-wider text-white/30 font-bold block mb-1">Project Phase</label>
                        <select
                          value={phase}
                          onChange={e => handlePhaseChange(e.target.value as any)}
                          className="w-full h-8 bg-black/40 border border-white/10 rounded-lg text-[11px] text-white px-3 focus:outline-none"
                        >
                          <option value="idea">Idea Phase</option>
                          <option value="sketching">Sketching</option>
                          <option value="in_development">In Development</option>
                          <option value="launched">Launched</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] uppercase tracking-wider text-white/30 font-bold block mb-1">Description</label>
                      <textarea
                        value={description}
                        onChange={e => setDescription(e.target.value)}
                        className="w-full bg-black/40 border border-white/10 rounded-lg text-xs text-white p-3 focus:outline-none h-16 resize-none"
                      />
                    </div>


                  </div>
                )}
              </div>
            )}

            {/* LOCAL SCAN TAB */}
            {!projectToEdit && activeFormTab === "local" && (
              <div className="space-y-4">

                {/* Step 1: Path picker */}
                {localScanStep === "pick" && (
                  <div className="space-y-3">
                    <div className="p-5 bg-black/20 border border-dashed border-purple-500/20 rounded-xl flex flex-col items-center gap-3 text-center">
                      <FolderOpen className="w-7 h-7 text-purple-400/80" />
                      <div>
                        <h3 className="text-xs font-semibold text-white">Import from Local Machine</h3>
                        <p className="text-[10px] text-white/40 mt-1 max-w-[300px] mx-auto leading-relaxed">
                          Paste the full path to your project folder, or click Browse to pick it from your computer.
                        </p>
                      </div>

                      {/* Path input row */}
                      <div className="w-full max-w-sm flex gap-2">
                        <input
                          type="text"
                          value={localPathInput}
                          onChange={e => setLocalPathInput(e.target.value)}
                          placeholder="e.g. C:\Projects\myapp"
                          className="flex-1 h-8 bg-black/50 border border-white/10 rounded-lg text-[11px] text-white font-mono px-3 focus:outline-none focus:border-purple-500/40 placeholder:text-white/20"
                          onKeyDown={e => { if (e.key === "Enter" && localPathInput.trim()) handleScanLocal(); }}
                          disabled={localScanning}
                        />
                        <button
                          type="button"
                          onClick={handleBrowseFolder}
                          disabled={localScanning}
                          className="h-8 px-3 text-[10px] font-semibold rounded-lg bg-white/5 border border-white/10 text-white/60 hover:bg-white/10 hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5"
                          title="Browse folder — opens native folder picker dialog on your computer"
                        >
                          {localScanning ? (
                            <div className="w-3 h-3 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                          ) : (
                            <FolderOpen className="w-3 h-3" />
                          )}
                          {localScanning ? "Opening..." : "Browse"}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={handleScanLocal}
                        disabled={localScanning || !localPathInput.trim()}
                        className="px-5 py-2 text-xs font-bold rounded-lg bg-purple-500 hover:bg-purple-600 text-white disabled:opacity-40 transition-all cursor-pointer flex items-center gap-1.5"
                      >
                        {localScanning ? (
                          <>
                            <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                            <span>Scanning...</span>
                          </>
                        ) : (
                          <>
                            <FolderOpen className="w-3.5 h-3.5" />
                            <span>Scan Folder</span>
                          </>
                        )}
                      </button>

                      <p className="text-[9px] text-white/20 font-mono">
                        Tip: Make sure the Wakeup agent is running in your terminal first.
                      </p>
                    </div>
                  </div>
                )}

                {folderPath && (
                  <div className="p-4 bg-white/[0.01] border border-white/5 rounded-xl space-y-4">
                    <div>
                      <label className="text-[9px] uppercase tracking-wider text-white/30 font-bold block mb-1">Selected Path</label>
                      <div className="text-[11px] font-mono text-purple-300 break-all select-all bg-black/30 p-2 rounded border border-white/5">
                        {folderPath}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="text-[10px] uppercase tracking-wider text-white/30 font-bold block mb-1">Project Name</label>
                        <input
                          type="text"
                          value={name}
                          onChange={e => setName(e.target.value)}
                          className="w-full h-8 bg-black/40 border border-white/10 rounded-lg text-xs text-white px-3 focus:outline-none"
                          required
                        />
                      </div>
                      <div>
                        <label className="text-[10px] uppercase tracking-wider text-white/30 font-bold block mb-1">Project Phase</label>
                        <select
                          value={phase}
                          onChange={e => handlePhaseChange(e.target.value as any)}
                          className="w-full h-8 bg-black/40 border border-white/10 rounded-lg text-[11px] text-white px-3 focus:outline-none"
                        >
                          <option value="idea">Idea Phase</option>
                          <option value="sketching">Sketching</option>
                          <option value="in_development">In Development</option>
                          <option value="launched">Launched</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] uppercase tracking-wider text-white/30 font-bold block mb-1">Description</label>
                      <textarea
                        value={description}
                        onChange={e => setDescription(e.target.value)}
                        className="w-full bg-black/40 border border-white/10 rounded-lg text-xs text-white p-3 focus:outline-none h-16 resize-none"
                      />
                    </div>

                    {githubUrl && (
                      <div>
                        <label className="text-[10px] uppercase tracking-wider text-white/30 block mb-1">Auto-detected GitHub Repo</label>
                        <input
                          type="text"
                          value={githubUrl}
                          disabled
                          className="w-full h-8 bg-black/20 border border-white/5 rounded-lg text-xs text-white/50 px-3 focus:outline-none font-mono"
                        />
                      </div>
                    )}


                  </div>
                )}
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/[0.04]">
              {projectToEdit ? (
                <button
                  type="button"
                  onClick={async () => {
                    if (!confirmDelete) {
                      setConfirmDelete(true);
                      return;
                    }
                    await deleteProject(projectToEdit.id);
                    useProjectOSStore.getState().selectProject(null);
                    setConfirmDelete(false);
                    onClose();
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all cursor-pointer ${
                    confirmDelete
                      ? "bg-red-500 text-white border-red-500 hover:bg-red-600"
                      : "bg-red-500/10 text-red-400 border-red-500/20 hover:bg-red-500/20"
                  }`}
                >
                  {confirmDelete ? "Confirm Delete?" : "Delete Project"}
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(false);
                    onClose();
                  }}
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-white/10 text-white hover:bg-white/15 transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={activeFormTab === "github" && !selectedRepo && !projectToEdit}
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-purple-500 hover:bg-purple-600 text-white transition-all cursor-pointer disabled:opacity-50"
                >
                  {projectToEdit ? "Update Project" : activeFormTab === "github" ? "Import Repository" : "Create Project"}
                </button>
              </div>
            </div>
          </form>
        </div>
      </motion.div>
    </div>
  );
}

// ─────────────────────────────────────────────
// Main Overlay Component
// ─────────────────────────────────────────────
export function ProjectOS() {
  const {
    isOpen,
    selectedProjectId,
    activeTab,
    close,
    selectProject,
    setTab,
    activePhase,
    setPhase,
    openCommandPalette
  } = useProjectOSStore();
  const { projects, addProject, deleteProject } = useProjectStore();

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [selectModalOpen, setSelectModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [curatedIds, setCuratedIds] = useState<string[]>([]);
  const [selectedDefaultPhase, setSelectedDefaultPhase] = useState<"launched" | "in_development" | "sketching" | "idea" | undefined>(undefined);

  // Deletion / Trash confirmation states
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deleteConfirmName, setDeleteConfirmName] = useState<string>("");
  const [isDraggingOverTrash, setIsDraggingOverTrash] = useState(false);
  const [isHtmlDragOver, setIsHtmlDragOver] = useState(false);

  const selectedProject = projects.find(p => p.id === selectedProjectId) || null;
  const selectedProjectResolvedPhase = selectedProject ? selectedProject.phase : null;

  const syncCuratedList = async (phase: string, newList: string[]) => {
    localStorage.setItem(`wakeup_curated_${phase}`, JSON.stringify(newList));
    if (phase === "launched") setCuratedLaunched(newList);
    else if (phase === "in_development") setCuratedInDev(newList);
    else if (phase === "sketching") setCuratedSketching(newList);
    else if (phase === "idea") setCuratedIdea(newList);

    const getStoredList = (ph: string) => {
      if (ph === phase) return newList;
      const stored = localStorage.getItem(`wakeup_curated_${ph}`);
      if (stored) {
        try { return JSON.parse(stored) as string[]; } catch { }
      }
      return ph === "launched" ? curatedLaunched :
        ph === "in_development" ? curatedInDev :
          ph === "sketching" ? curatedSketching : curatedIdea;
    };

    const launched = getStoredList("launched");
    const inDev = getStoredList("in_development");
    const sketching = getStoredList("sketching");
    const idea = getStoredList("idea");

    const orderedIds = [...launched, ...inDev, ...sketching, ...idea];

    try {
      const res = await fetch("/api/projects/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedIds })
      });
      if (res.ok) {
        localStorage.removeItem(`wakeup_curated_launched`);
        localStorage.removeItem(`wakeup_curated_in_development`);
        localStorage.removeItem(`wakeup_curated_sketching`);
        localStorage.removeItem(`wakeup_curated_idea`);
        setCuratedLaunched([]);
        setCuratedInDev([]);
        setCuratedSketching([]);
        setCuratedIdea([]);
        await useProjectStore.getState().fetchProjects();
      }
    } catch (err) {
      console.error("Failed to sync project order:", err);
    }
  };

  const handleHideProject = (projectId: string, phase: string) => {
    const key = `wakeup_curated_${phase}`;
    const stored = localStorage.getItem(key);
    if (stored) {
      try {
        let list = JSON.parse(stored) as string[];
        list = list.filter(id => id !== projectId);
        localStorage.setItem(key, JSON.stringify(list));
        
        // Add to hidden list
        const hiddenStored = localStorage.getItem("wakeup_curated_hidden");
        const hiddenList = hiddenStored ? JSON.parse(hiddenStored) : [];
        if (!hiddenList.includes(projectId)) {
          hiddenList.push(projectId);
          localStorage.setItem("wakeup_curated_hidden", JSON.stringify(hiddenList));
        }
        loadCurationLists();
      } catch { }
    }
  };

  const handleDeleteConfirm = async (id: string) => {
    try {
      await deleteProject(id);

      // Clean up curated lists from localStorage
      ["launched", "in_development", "sketching", "idea"].forEach(phaseId => {
        const key = `wakeup_curated_${phaseId}`;
        const stored = localStorage.getItem(key);
        if (stored) {
          try {
            let list = JSON.parse(stored) as string[];
            if (list.includes(id)) {
              list = list.filter(item => item !== id);
              localStorage.setItem(key, JSON.stringify(list));
            }
          } catch { }
        }
      });

      // Clean up hidden list
      const hiddenStored = localStorage.getItem("devos_curated_hidden");
      if (hiddenStored) {
        try {
          let hiddenList = JSON.parse(hiddenStored) as string[];
          if (hiddenList.includes(id)) {
            hiddenList = hiddenList.filter(item => item !== id);
            localStorage.setItem("devos_curated_hidden", JSON.stringify(hiddenList));
          }
        } catch {}
      }

      loadCurationLists();
      
      selectProject(null); // Unconditionally redirect to main Command Center Dashboard on deletion
      setDeleteConfirmId(null);
      setDeleteConfirmName("");
    } catch (err: any) {
      alert(`Failed to delete: ${err.message}`);
    }
  };

  const handleMoveProjectPhase = async (projectId: string, newPhase: string) => {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;
    const oldPhase = project.phase;
    if (oldPhase === newPhase) return;

    try {
      await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phase: newPhase })
      });
      useProjectStore.getState().updateProject(project.id, { phase: newPhase as any });

      // Remove from old curation list
      const oldKey = `wakeup_curated_${oldPhase}`;
      const oldStored = localStorage.getItem(oldKey);
      let oldList: string[] = [];
      if (oldStored) {
        try {
          oldList = JSON.parse(oldStored) as string[];
          oldList = oldList.filter(id => id !== project.id);
        } catch { }
      }

      // Add to new curation list
      const newKey = `wakeup_curated_${newPhase}`;
      const newStored = localStorage.getItem(newKey);
      let newList: string[] = [];
      if (newStored) {
        try { newList = JSON.parse(newStored); } catch { }
      }
      if (!newList.includes(project.id)) {
        newList.push(project.id);
      }

      localStorage.setItem(oldKey, JSON.stringify(oldList));
      
      // Remove from hidden list if it was previously hidden
      const hiddenStored = localStorage.getItem("wakeup_curated_hidden");
      if (hiddenStored) {
        try {
          let hiddenList = JSON.parse(hiddenStored) as string[];
          hiddenList = hiddenList.filter(id => id !== project.id);
          localStorage.setItem("wakeup_curated_hidden", JSON.stringify(hiddenList));
        } catch { }
      }

      loadCurationLists();
    } catch (err) {
      console.error(err);
    }
  };

  // Curation lists state for all 4 phases
  const [curatedLaunched, setCuratedLaunched] = useState<string[]>([]);
  const [curatedInDev, setCuratedInDev] = useState<string[]>([]);
  const [curatedSketching, setCuratedSketching] = useState<string[]>([]);
  const [curatedIdea, setCuratedIdea] = useState<string[]>([]);

  const loadCurationLists = () => {
    if (typeof window !== "undefined") {
      const migrationKey = "wakeup_curated_migrated_v5";
      if (!localStorage.getItem(migrationKey)) {
        localStorage.setItem("wakeup_curated_launched", JSON.stringify([]));
        localStorage.setItem("wakeup_curated_in_development", JSON.stringify([]));
        localStorage.setItem("wakeup_curated_sketching", JSON.stringify([]));
        localStorage.setItem("wakeup_curated_idea", JSON.stringify([]));
        localStorage.setItem(migrationKey, "true");
      }

      const getStoredList = (phase: string) => {
        const stored = localStorage.getItem(`wakeup_curated_${phase}`);
        if (stored) {
          try { return JSON.parse(stored) as string[]; } catch { return []; }
        }
        return null;
      };

      let launched = getStoredList("launched");
      let inDev = getStoredList("in_development");
      let sketching = getStoredList("sketching");
      let idea = getStoredList("idea");

      // Initialize lists if they do not exist to empty
      if (launched === null) {
        launched = [];
        localStorage.setItem("wakeup_curated_launched", JSON.stringify(launched));
      }
      if (inDev === null) {
        inDev = [];
        localStorage.setItem("wakeup_curated_in_development", JSON.stringify(inDev));
      }
      if (sketching === null) {
        sketching = [];
        localStorage.setItem("wakeup_curated_sketching", JSON.stringify(sketching));
      }
      if (idea === null) {
        idea = [];
        localStorage.setItem("wakeup_curated_idea", JSON.stringify(idea));
      }

      setCuratedLaunched(launched);
      setCuratedInDev(inDev);
      setCuratedSketching(sketching);
      setCuratedIdea(idea);
    }
  };

  useEffect(() => {
    loadCurationLists();
  }, [projects, isOpen]);

  // Automatically add any uncurated projects to their respective phase lists
  useEffect(() => {
    if (typeof window === "undefined" || !isOpen) return;
    let modified = false;

    // Get all currently curated IDs
    const currentCuratedIds = new Set([
      ...curatedLaunched,
      ...curatedInDev,
      ...curatedSketching,
      ...curatedIdea
    ]);

    const hiddenStored = localStorage.getItem("devos_curated_hidden");
    const hiddenIds = new Set(hiddenStored ? JSON.parse(hiddenStored) : []);

    projects.forEach(p => {
      if (!currentCuratedIds.has(p.id) && !hiddenIds.has(p.id)) {
        const resolvedPhase = p.phase;
        
        // Skip code projects that are in the "idea" phase so they don't auto-curate onto the Idea board
        if (resolvedPhase === "idea" && p.type !== "idea") {
          return;
        }

        const key = `wakeup_curated_${resolvedPhase}`;
        const stored = localStorage.getItem(key);
        let list: string[] = [];
        if (stored) {
          try { list = JSON.parse(stored); } catch { }
        }
        if (!list.includes(p.id)) {
          list.push(p.id);
          localStorage.setItem(key, JSON.stringify(list));
          modified = true;
        }
      }
    });

    if (modified) {
      loadCurationLists();
    }
  }, [projects, curatedLaunched, curatedInDev, curatedSketching, curatedIdea, isOpen]);

  // Automatically move project IDs in curated lists when their DB phase shifts!
  useEffect(() => {
    if (typeof window === "undefined") return;
    let modified = false;
    projects.forEach(p => {
      const resolvedPhase = p.phase;
      // Find if this project is currently curated in a phase that doesn't match its DB phase
      PHASES.forEach(phaseObj => {
        if (resolvedPhase !== phaseObj.id) {
          const key = `wakeup_curated_${phaseObj.id}`;
          const stored = localStorage.getItem(key);
          if (stored) {
            try {
              let list = JSON.parse(stored) as string[];
              if (list.includes(p.id)) {
                // Remove from incorrect phase list
                list = list.filter(id => id !== p.id);
                localStorage.setItem(key, JSON.stringify(list));
                modified = true;

                // Add to correct phase list if it isn't hidden
                const hiddenStored = localStorage.getItem("wakeup_curated_hidden");
                const hiddenIds = new Set(hiddenStored ? JSON.parse(hiddenStored) : []);

                if (!hiddenIds.has(p.id)) {
                  // Skip code projects in "idea" phase
                  if (resolvedPhase === "idea" && p.type !== "idea") {
                    return;
                  }
                  const correctKey = `wakeup_curated_${resolvedPhase}`;
                  const correctStored = localStorage.getItem(correctKey);
                  const correctList = correctStored ? JSON.parse(correctStored) : [];
                  if (!correctList.includes(p.id)) {
                    correctList.push(p.id);
                    localStorage.setItem(correctKey, JSON.stringify(correctList));
                  }
                }
              }
            } catch { }
          }
        }
      });
    });
    if (modified) {
      loadCurationLists();
    }
  }, [projects]);

  // Keyboard shortcut hook
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;
      if (e.key === "Escape") {
        // useProjectOSStore handles ESC or manual trigger handles it here
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openCommandPalette();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, openCommandPalette]);

  if (!isOpen) return null;

  // Curated lists
  const launchedProjects = projects.filter(p => p.phase === "launched" && curatedLaunched.includes(p.id));
  const inDevProjects = projects.filter(p => {
    return p.phase === "in_development" && curatedInDev.includes(p.id);
  });
  const sketchingProjects = projects.filter(p => p.phase === "sketching" && curatedSketching.includes(p.id));
  const ideaProjects = projects.filter(p => {
    return p.phase === "idea" && p.type === "idea" && curatedIdea.includes(p.id);
  });

  // Curated list for the currently active phase tab (for left rail sidebar list)
  const sidebarPhase = selectedProjectResolvedPhase || activePhase;
  const activeCuratedList =
    sidebarPhase === "launched" ? launchedProjects :
      sidebarPhase === "in_development" ? inDevProjects :
        sidebarPhase === "sketching" ? sketchingProjects : ideaProjects;

  // Filter sidebar projects by active tab & search query
  const filteredProjects = activeCuratedList.filter(p => {
    if (searchQuery) {
      const match = `${p.name} ${p.description} ${p.tags.join(" ")}`.toLowerCase();
      return match.includes(searchQuery.toLowerCase());
    }
    return true;
  });

  // Group into pinned and regular for the sidebar
  const pinnedProjects = filteredProjects.filter(p => p.pinned);
  const otherProjects = filteredProjects.filter(p => !p.pinned);

  // Stats calculation by phase (all DB projects, not curated only, to match totals)
  const stats = {
    launched: projects.filter(p => p.phase === "launched").length,
    in_development: projects.filter(p => p.phase === "in_development").length,
    sketching: projects.filter(p => p.phase === "sketching").length,
    idea: projects.filter(p => p.phase === "idea" && p.type === "idea").length,
  };

  // Dashboard general stats based on all curated projects across all columns
  const allCuratedProjects = [...launchedProjects, ...inDevProjects, ...sketchingProjects, ...ideaProjects];
  const totalCuratedCount = allCuratedProjects.length;
  const codeProjectsCount = allCuratedProjects.filter(p => p.type === "code").length;
  const ideaProjectsCount = allCuratedProjects.filter(p => p.type === "idea").length;
  const avgProgress = allCuratedProjects.length > 0
    ? Math.round(allCuratedProjects.reduce((sum, p) => sum + (p.completionPercentage ?? 0), 0) / allCuratedProjects.length)
    : 0;

  // Quick phase shifter handler for visual board columns
  const shiftPhase = async (project: Project, direction: "left" | "right") => {
    const currentIndex = PHASES.findIndex(ph => ph.id === project.phase);
    let newIndex = currentIndex;
    if (direction === "left") {
      newIndex = Math.max(0, currentIndex - 1);
    } else {
      newIndex = Math.min(PHASES.length - 1, currentIndex + 1);
    }
    if (newIndex === currentIndex) return;

    const oldPhase = project.phase;
    const newPhase = PHASES[newIndex].id;

    try {
      await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phase: newPhase })
      });
      useProjectStore.getState().updateProject(project.id, { phase: newPhase as any });

      // Remove from old curation list
      const oldKey = `wakeup_curated_${oldPhase}`;
      const oldStored = localStorage.getItem(oldKey);
      let oldList: string[] = [];
      if (oldStored) {
        try {
          oldList = JSON.parse(oldStored) as string[];
          oldList = oldList.filter(id => id !== project.id);
        } catch { }
      }

      // Add to new curation list
      const newKey = `wakeup_curated_${newPhase}`;
      const newStored = localStorage.getItem(newKey);
      let newList: string[] = [];
      if (newStored) {
        try { newList = JSON.parse(newStored); } catch { }
      }
      if (!newList.includes(project.id)) {
        newList.push(project.id);
      }

      localStorage.setItem(oldKey, JSON.stringify(oldList));
      await syncCuratedList(newPhase, newList);
    } catch (err) {
      console.error(err);
    }
  };

  const renderStars = (rating: number) => {
    return (
      <div className="flex gap-0.5 select-none">
        {[1, 2, 3, 4, 5].map((star) => (
          <span
            key={star}
            className={`w-1.5 h-1.5 rounded-full ${star <= rating ? "bg-purple-400" : "bg-white/15"
              }`}
          />
        ))}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0a0a0f] flex flex-col pointer-events-auto select-text text-foreground">
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.98 }}
        transition={{ duration: 0.15 }}
        className="w-full h-full flex flex-col bg-surface-0"
      >
        {/* TopBar Header (52px height) */}
        <div className="h-12 flex items-center px-4 border-b border-surface-border flex-shrink-0 bg-surface-1 select-none justify-between">
          <div className="flex items-center gap-1.5">
            <button onClick={close} className="flex items-center gap-1.5 text-white/40 hover:text-white/70 transition-colors mr-2 cursor-pointer text-xs font-semibold">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Wakeup</span>
            </button>
            <span className="text-white/20 text-xs">/</span>
            <button onClick={() => selectProject(null)} className="text-xs text-white/50 hover:text-white font-medium cursor-pointer">
              Projects
            </button>
            {selectedProject && (
              <>
                <span className="text-white/20 text-xs">/</span>
                <span className="text-xs text-white font-semibold flex items-center gap-1.5">
                  {selectedProject.pinned && <Star className="w-3 h-3 text-amber-400 fill-amber-400" />}
                  {selectedProject.name}
                </span>
              </>
            )}
          </div>

          {/* Center search element to open Command Palette */}
          <div className="flex-1 max-w-sm mx-4 relative">
            <button
              onClick={openCommandPalette}
              className="w-full h-7 rounded-lg bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.06] hover:border-white/15 px-3 flex items-center justify-between text-left transition-all cursor-pointer text-white/35"
            >
              <span className="text-[11px] flex items-center gap-2">
                <Search className="w-3.5 h-3.5" /> Search command panel...
              </span>
              <kbd className="text-[9px] font-mono bg-white/5 border border-white/10 px-1 py-0.5 rounded text-white/40">
                ⌘K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-3">
            {selectedProject && (
              <>
                <button
                  onClick={() => setEditModalOpen(true)}
                  className="w-7 h-7 flex items-center justify-center rounded-lg bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.08] hover:text-white text-white/60 transition-colors cursor-pointer"
                  title="Configure project"
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>
                <PhaseBadge project={selectedProject} />
              </>
            )}
            <button
              onClick={close}
              className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-white/[0.06] text-white/45 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Workspace Body Layout */}
        <div className="flex flex-1 min-h-0">

          {/* Left Rail Sidebar */}
          {selectedProjectId && selectedProjectResolvedPhase !== "idea" && (
            <div className="w-60 border-r border-surface-border bg-surface-1 flex flex-col flex-shrink-0 select-none">

              {/* Sidebar projects list search filter */}
              <div className="p-2 border-b border-surface-border bg-[#07070a] flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 text-white/20 shrink-0 ml-1.5" />
                <input
                  type="text"
                  placeholder="Filter phase projects..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full bg-transparent text-[11px] text-white placeholder-white/20 focus:outline-none"
                />
                {searchQuery && (
                  <button onClick={() => setSearchQuery("")} className="text-white/25 hover:text-white/50 cursor-pointer pr-1">
                    ✕
                  </button>
                )}
              </div>

              {/* Scrollable Projects lists */}
              <div className="flex-1 overflow-y-auto py-2 custom-scrollbar">
                {/* Pinned Projects Section */}
                {pinnedProjects.length > 0 && (
                  <div className="mb-4">
                    <span className="px-3 py-1 flex items-center gap-1 text-[9px] font-bold uppercase tracking-widest text-white/25 font-mono">
                      <Star className="w-2.5 h-2.5 text-amber-400 fill-amber-400 shrink-0" /> Pinned
                    </span>
                    <div className="space-y-0.5 mt-1">
                      {pinnedProjects.map(p => {
                        const badge = TYPE_BADGES[p.type] || TYPE_BADGES.code;
                        const Icon = badge.icon;
                        const isSelected = selectedProjectId === p.id;
                        return (
                          <button
                            key={p.id}
                            onClick={() => selectProject(p.id)}
                            className={`w-full text-left px-3 py-1.5 flex items-center gap-2 border-l-2 transition-all cursor-pointer group/item
                              ${isSelected
                                ? 'bg-white/[0.06] text-white border-amber-500 font-semibold'
                                : 'text-white/50 hover:text-white/80 hover:bg-white/[0.02] border-transparent'}`}
                          >
                            <ProjectIcon project={p} className="w-3.5 h-3.5" />
                            <span className="text-[12px] truncate flex-1">{p.name}</span>
                            {p.folderPath && (
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  window.open(`vscode://file/${p.folderPath}`);
                                }}
                                className="text-white/35 hover:text-blue-400 p-0.5 hover:bg-white/5 rounded transition-all cursor-pointer opacity-0 group-hover/item:opacity-100 shrink-0"
                                title="Open in VS Code"
                              >
                                <Code2 className="w-3.5 h-3.5 text-blue-400" />
                              </span>
                            )}
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteConfirmId(p.id);
                                setDeleteConfirmName(p.name);
                              }}
                              className="text-white/35 hover:text-red-400 p-0.5 hover:bg-white/5 rounded transition-all cursor-pointer opacity-0 group-hover/item:opacity-100 shrink-0 ml-1"
                              title="Delete Project"
                            >
                              <Trash2 className="w-3 h-3 text-red-400" />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Regular Projects Section */}
                {otherProjects.length > 0 && (
                  <div className="mb-4">
                    <span className="px-3 py-1 text-[9px] font-bold uppercase tracking-widest text-white/20 block font-mono">
                      {pinnedProjects.length > 0 ? "Other projects" : "Projects"}
                    </span>
                    <div className="space-y-0.5 mt-1">
                      {otherProjects.map(p => {
                        const badge = TYPE_BADGES[p.type] || TYPE_BADGES.code;
                        const Icon = badge.icon;
                        const isSelected = selectedProjectId === p.id;
                        return (
                          <button
                            key={p.id}
                            onClick={() => selectProject(p.id)}
                            className={`w-full text-left px-3 py-1.5 flex items-center gap-2 border-l-2 transition-all cursor-pointer group/item
                              ${isSelected
                                ? 'bg-white/[0.06] text-white border-amber-500 font-semibold'
                                : 'text-white/50 hover:text-white/80 hover:bg-white/[0.02] border-transparent'}`}
                          >
                            <ProjectIcon project={p} className="w-3.5 h-3.5" />
                            <span className="text-[12px] truncate flex-1">{p.name}</span>
                            {p.folderPath && (
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  window.open(`vscode://file/${p.folderPath}`);
                                }}
                                className="text-white/35 hover:text-blue-400 p-0.5 hover:bg-white/5 rounded transition-all cursor-pointer opacity-0 group-hover/item:opacity-100 shrink-0"
                                title="Open in VS Code"
                              >
                                <Code2 className="w-3.5 h-3.5 text-blue-400" />
                              </span>
                            )}
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteConfirmId(p.id);
                                setDeleteConfirmName(p.name);
                              }}
                              className="text-white/35 hover:text-red-400 p-0.5 hover:bg-white/5 rounded transition-all cursor-pointer opacity-0 group-hover/item:opacity-100 shrink-0 ml-1"
                              title="Delete Project"
                            >
                              <Trash2 className="w-3 h-3 text-red-400" />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Bottom New button */}
              <div className="p-3 border-t border-surface-border">
                <button
                  onClick={() => setCreateModalOpen(true)}
                  className="w-full py-1.5 text-xs text-amber-400 hover:text-amber-300 border border-amber-500/20 hover:border-amber-500/40 rounded-lg transition-all cursor-pointer text-center font-medium bg-amber-500/5 flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Project</span>
                </button>
              </div>
            </div>
          )}

          {/* Right Main Panel */}
          {selectedProject ? (
            <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-surface-0">
              {/* Unified Project Workspace */}
              <div className="flex-1 min-h-0 overflow-hidden">
                {selectedProjectResolvedPhase === "idea" ? (
                  <IdeaCanvasView project={selectedProject} />
                ) : (
                  <ProjectControlRoom
                    project={selectedProject}
                    tasksSection={
                      <div className="bg-[#0a0a0f] border border-white/[0.06] rounded-xl p-4">
                        <ProjectTasksTab project={selectedProject} isNested={false} />
                      </div>
                    }
                    ideasSection={
                      <div className="bg-[#0a0a0f] border border-white/[0.06] rounded-xl h-[460px] overflow-hidden">
                        <IdeasTab project={selectedProject} />
                      </div>
                    }
                    mediaSection={<MediaVaultTab project={selectedProject} />}
                  />
                )}
              </div>
            </div>
          ) : (
            <ProjectsPortfolioView
              projects={projects}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onSelectProject={(id) => selectProject(id)}
              onOpenCreateModal={(defaultPhase) => {
                setSelectedDefaultPhase(defaultPhase || "in_development");
                setCreateModalOpen(true);
              }}
              onRequestDeleteProject={(p) => {
                setDeleteConfirmId(p.id);
                setDeleteConfirmName(p.name);
              }}
            />
          )}

        </div>

        {/* Project Board Curation Modal */}
        {selectModalOpen && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm select-none">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              className="w-full max-w-md bg-[#121217] border border-white/[0.08] rounded-xl overflow-hidden shadow-2xl flex flex-col max-h-[70vh]"
            >
              <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-white">Manage Phase Board</h2>
                  <p className="text-[10px] text-white/40 font-mono mt-0.5">
                    Select projects to display in {PHASES.find(p => p.id === activePhase)?.label}
                  </p>
                </div>
                <button onClick={() => setSelectModalOpen(false)} className="text-white/40 hover:text-white/70 transition-colors cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-2 custom-scrollbar">
                {projects.length === 0 ? (
                  <p className="text-center text-xs text-white/30 py-8 italic">No projects registered. Create a project first.</p>
                ) : (
                  projects.map(p => {
                    const activeCuratedIds =
                      activePhase === "launched" ? curatedLaunched :
                        activePhase === "in_development" ? curatedInDev :
                          activePhase === "sketching" ? curatedSketching : curatedIdea;

                    const isCuratedInThisPhase = activeCuratedIds.includes(p.id) && p.phase === activePhase;
                    const belongsToOtherPhase = p.phase !== activePhase;

                    return (
                      <label
                        key={p.id}
                        className="flex items-center justify-between p-3 rounded-lg border border-white/[0.04] bg-white/[0.01] hover:bg-white/[0.03] cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={isCuratedInThisPhase}
                            onChange={async (e) => {
                              const checked = e.target.checked;
                              let updatedList = [...activeCuratedIds];

                              if (checked) {
                                if (!updatedList.includes(p.id)) {
                                  updatedList.push(p.id);
                                }
                                // Remove from hidden list
                                const hiddenStored = localStorage.getItem("devos_curated_hidden");
                                if (hiddenStored) {
                                  try {
                                    let hiddenList = JSON.parse(hiddenStored) as string[];
                                    hiddenList = hiddenList.filter(id => id !== p.id);
                                    localStorage.setItem("devos_curated_hidden", JSON.stringify(hiddenList));
                                  } catch {}
                                }
                                if (p.phase !== activePhase) {
                                  try {
                                    await fetch(`/api/projects/${p.id}`, {
                                      method: 'PATCH',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({ phase: activePhase })
                                    });
                                    useProjectStore.getState().updateProject(p.id, { phase: activePhase as any });
                                  } catch (err) {
                                    console.error(err);
                                  }
                                }
                              } else {
                                updatedList = updatedList.filter(id => id !== p.id);
                                // Add to hidden list
                                const hiddenStored = localStorage.getItem("devos_curated_hidden");
                                const hiddenList = hiddenStored ? JSON.parse(hiddenStored) : [];
                                if (!hiddenList.includes(p.id)) {
                                  hiddenList.push(p.id);
                                  localStorage.setItem("devos_curated_hidden", JSON.stringify(hiddenList));
                                }
                              }

                              await syncCuratedList(activePhase, updatedList);
                            }}
                            className="w-4 h-4 rounded border-white/20 bg-black/40 text-purple-500 focus:ring-purple-500 focus:ring-offset-0 cursor-pointer"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">{p.name}</p>
                            <p className="text-[10px] text-white/30 truncate">
                              {belongsToOtherPhase
                                ? `Current Phase: ${PHASES.find(ph => ph.id === p.phase)?.label || p.phase}`
                                : p.description || "No description"
                              }
                            </p>
                          </div>
                        </div>
                        <div className="shrink-0">
                          {getTypeBadge(p.type)}
                        </div>
                      </label>
                    );
                  })
                )}
              </div>

              <div className="px-5 py-3 border-t border-white/[0.06] bg-black/20 flex justify-end">
                <button
                  onClick={() => setSelectModalOpen(false)}
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-white text-black hover:bg-white/90 transition-all cursor-pointer"
                >
                  Done
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Create / Edit Project Modals */}
        <ProjectFormModal
          isOpen={createModalOpen}
          onClose={() => {
            setCreateModalOpen(false);
            setSelectedDefaultPhase(undefined);
          }}
          defaultPhase={selectedDefaultPhase}
          onSaveSuccess={(newProj) => {
            const key = `wakeup_curated_${newProj.phase}`;
            const stored = localStorage.getItem(key);
            let list: string[] = [];
            if (stored) {
              try { list = JSON.parse(stored); } catch { }
            }
            if (!list.includes(newProj.id)) {
              list.push(newProj.id);
              localStorage.setItem(key, JSON.stringify(list));
            }
            
            // Remove from hidden list if present
            const hiddenStored = localStorage.getItem("devos_curated_hidden");
            if (hiddenStored) {
              try {
                let hiddenList = JSON.parse(hiddenStored) as string[];
                hiddenList = hiddenList.filter(id => id !== newProj.id);
                localStorage.setItem("devos_curated_hidden", JSON.stringify(hiddenList));
              } catch {}
            }

            loadCurationLists();
            selectProject(null);
          }}
        />

        <ProjectFormModal
          isOpen={editModalOpen}
          onClose={() => setEditModalOpen(false)}
          projectToEdit={selectedProject}
        />

        {/* Delete Confirmation Modal */}
        {deleteConfirmId && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm select-none">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              className="w-full max-w-sm bg-[#121217] border border-red-500/20 rounded-xl overflow-hidden shadow-2xl p-5 space-y-4"
            >
              <div className="flex items-center gap-3 text-red-400">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <h3 className="text-sm font-semibold text-white">Delete Confirmation</h3>
              </div>

              <p className="text-xs text-white/60 leading-relaxed">
                Are you sure you want to permanently delete <strong className="text-white font-semibold font-mono">&ldquo;{deleteConfirmName}&rdquo;</strong>? This will remove all its ideas, tasks, and connection metadata.
              </p>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => {
                    setDeleteConfirmId(null);
                    setDeleteConfirmName("");
                  }}
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-white/[0.05] border border-white/10 text-white/70 hover:bg-white/[0.08] hover:text-white transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleDeleteConfirm(deleteConfirmId)}
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-red-500 text-white hover:bg-red-600 transition-all cursor-pointer shadow-[0_0_15px_rgba(239,68,68,0.2)]"
                >
                  Delete
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Command Palette */}
        <ProjectOSCommandPalette
          onOpenCreateModal={() => setCreateModalOpen(true)}
        />

      </motion.div>
    </div>
  );
}