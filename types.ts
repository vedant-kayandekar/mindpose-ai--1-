export type YogaIssue = 'Stress' | 'Back pain' | 'Low flexibility';
export type ExperienceLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export interface UserPreferences {
  issue: YogaIssue;
  level: ExperienceLevel;
  duration: number;
  age: number;
}

export interface YogaPose {
  pose_name: string;
  sanskrit_name: string;
  description: string;
  hold_seconds: number;
  repetitions: number;
  modifications: string;
  contraindications: string;
}

export interface BreathingExercise {
  name: string;
  pattern: string;
  duration_minutes: number;
  notes: string;
}

export interface YogaPlan {
  routine: YogaPose[];
  breathing: BreathingExercise[];
  audio_script: string;
  diet: string[];
  safety: string[];
}

export enum AppState {
  LANDING = 'LANDING',
  FORM = 'FORM',
  LOADING = 'LOADING',
  RESULTS = 'RESULTS',
  SESSION = 'SESSION',
  COMPANION = 'COMPANION',
  ERROR = 'ERROR',
}

export type CompanionPersona = 'Friend' | 'Teacher' | 'Motivator';

export type FacialExpression = 'smile' | 'sad' | 'angry' | 'surprised' | 'funnyFace' | 'default';
export type AvatarAnimation = 'Talking_0' | 'Talking_1' | 'Talking_2' | 'Crying' | 'Laughing' | 'Rumba' | 'Idle' | 'Terrified' | 'Angry';

export interface CompanionMessagePart {
  text: string;
  facialExpression: FacialExpression;
  animation: AvatarAnimation;
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string; // For display
  parts?: CompanionMessagePart[]; // For playing
  timestamp: number;
}

// --- Pose Correction Types ---

export interface PoseCorrectionResponse {
  confidence: 'low' | 'medium' | 'high';
  hints: string[];
  safety_note: string;
}