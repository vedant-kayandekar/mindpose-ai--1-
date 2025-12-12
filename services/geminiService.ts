import { GoogleGenAI, Type, Modality } from "@google/genai";
import { UserPreferences, YogaPlan, CompanionPersona, CompanionMessagePart, PoseCorrectionResponse } from "../types";

const getApiKey = (): string => {
  const key = process.env.API_KEY;
  if (!key) {
    console.error("API_KEY is missing from environment variables.");
    throw new Error("API configuration error: Missing API Key.");
  }
  return key;
};

// --- Plan Generation ---

export const generateYogaPlan = async (prefs: UserPreferences): Promise<YogaPlan> => {
  const apiKey = getApiKey();
  const ai = new GoogleGenAI({ apiKey });

  const systemPrompt = `
    You are a certified yoga instructor and nutrition coach. 
    You prioritize safety over intensity.
    Condition-specific constraints:
    - Back pain: Avoid deep forward folds, extreme twists, aggressive backbends.
    - Stress: Focus on calming sequences.
    - Low flexibility: Focus on progressive stretching, props.
    
    IMPORTANT: Every pose must have a 'hold_seconds' value of 30.
  `;

  const userPrompt = `
    Generate a safe, personalized yoga plan:
    - Issue: ${prefs.issue}
    - Level: ${prefs.level}
    - Age: ${prefs.age}
    
    Strictly set hold_seconds to 30 for every pose in the routine.
  `;

  const response = await ai.models.generateContent({
    model: 'gemini-3-pro-preview',
    contents: userPrompt,
    config: {
      systemInstruction: systemPrompt,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          routine: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                pose_name: { type: Type.STRING },
                sanskrit_name: { type: Type.STRING },
                description: { type: Type.STRING },
                hold_seconds: { type: Type.INTEGER },
                repetitions: { type: Type.INTEGER },
                modifications: { type: Type.STRING },
                contraindications: { type: Type.STRING },
              },
              required: ["pose_name", "description", "hold_seconds"],
            },
          },
          breathing: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                pattern: { type: Type.STRING },
                duration_minutes: { type: Type.NUMBER },
                notes: { type: Type.STRING },
              },
            },
          },
          audio_script: { type: Type.STRING },
          diet: { type: Type.ARRAY, items: { type: Type.STRING } },
          safety: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
      },
    },
  });

  const text = response.text;
  if (!text) throw new Error("No response text from Gemini.");
  return JSON.parse(text);
};

// --- Image Generation ---

export const generatePoseImage = async (poseName: string): Promise<string> => {
  const apiKey = getApiKey();
  const ai = new GoogleGenAI({ apiKey });

  // Gemini Nano/Flash Image model
  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash-image',
    contents: `Generate a clear, instructional, photorealistic image of a person performing the yoga pose: "${poseName}". White background, minimal style, easy to understand form.`,
  });

  const candidates = response.candidates;
  if (candidates && candidates[0]?.content?.parts) {
     for (const part of candidates[0].content.parts) {
        if (part.inlineData && part.inlineData.data) {
           return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
        }
     }
  }
  
  // Fallback if no image found
  throw new Error("Could not generate image");
};

// --- Text to Speech ---

export const generateGeminiTTS = async (text: string): Promise<ArrayBuffer> => {
  const apiKey = getApiKey();
  const ai = new GoogleGenAI({ apiKey });

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash-preview-tts",
    contents: { parts: [{ text }] },
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          // 'Aoede' is a deep, Victorian, British female voice. 
          // 'Kore' is a chill, soft, American female voice.
          // Switching to Aoede to ensure distinct female tone.
          prebuiltVoiceConfig: { voiceName: 'Aoede' }, 
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) throw new Error("No audio generated");

  // Decode base64 to ArrayBuffer
  const binaryString = atob(base64Audio);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
};

// --- Companion Chat ---

export const generateCompanionResponse = async (
  history: { role: string; parts: { text: string }[] }[],
  persona: CompanionPersona,
  userMessage: string
): Promise<CompanionMessagePart> => {
  const apiKey = getApiKey();
  const ai = new GoogleGenAI({ apiKey });

  let personaInstruction = "";
  switch (persona) {
    case 'Friend': personaInstruction = "You are a supportive yoga friend."; break;
    case 'Teacher': personaInstruction = "You are a wise yoga teacher."; break;
    case 'Motivator': personaInstruction = "You are a high-energy motivator."; break;
  }

  const systemInstruction = `
    ${personaInstruction}
    Reply with a SINGLE JSON object containing: text, facialExpression, and animation.
    Keep your response SHORT, CONCISE, and helpful. Maximum 2 sentences.
    facialExpression options: smile, sad, angry, surprised, funnyFace, default.
    animation options: Talking_0, Talking_1, Talking_2, Crying, Laughing, Rumba, Idle, Terrified, Angry.
  `;

  // We use generateContent instead of chat.sendMessage to enforce JSON schema strictly on every turn
  // Re-constructing history for the prompt context
  const historyText = history.map(h => `${h.role}: ${h.parts[0].text}`).join('\n');
  const fullPrompt = `${historyText}\nuser: ${userMessage}\nReply with the JSON object.`;

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: fullPrompt,
    config: {
      systemInstruction: systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
          facialExpression: { type: Type.STRING, enum: ['smile', 'sad', 'angry', 'surprised', 'funnyFace', 'default'] },
          animation: { type: Type.STRING, enum: ['Talking_0', 'Talking_1', 'Talking_2', 'Crying', 'Laughing', 'Rumba', 'Idle', 'Terrified', 'Angry'] },
        },
        required: ["text", "facialExpression", "animation"]
      }
    }
  });

  const text = response.text;
  if (!text) return { text: "I am listening.", animation: "Idle", facialExpression: "default" };
  
  try {
    return JSON.parse(text) as CompanionMessagePart;
  } catch (e) {
    console.error("Failed to parse companion JSON", e);
    return { text: text, animation: "Talking_0", facialExpression: "default" };
  }
};

// --- Pose Correction (Beta) ---

export const generatePoseCorrection = async (
  base64Image: string,
  poseName: string,
  instructions: string,
  poseSummary: string
): Promise<PoseCorrectionResponse> => {
  const apiKey = getApiKey();
  const ai = new GoogleGenAI({ apiKey });

  const systemInstruction = `
    You are a certified yoga instructor providing gentle, non-medical alignment suggestions for yoga poses.
    You are seeing a single camera frame of the user attempting a yoga pose plus a structured summary of their body angles from a pose-estimation model.
    Your task is to give at most 2 short, simple, safe alignment hints to help them move closer to the written ideal instructions.
    Never mention injuries, diseases, or diagnoses.
    Do not recommend extreme adjustments or any movement that might cause pain.
    If the pose looks unsafe or very unclear, say that the system cannot confidently guide this pose and tell the user to stop and consult a qualified teacher.
    Return your output as strict JSON.
  `;

  const userPrompt = `
    Pose: ${poseName}
    Ideal Instructions: ${instructions}
    
    MediaPipe Pose Summary:
    ${poseSummary}
    
    Please analyze the attached image frame and the summary above.
  `;

  const response = await ai.models.generateContent({
    model: 'gemini-3-pro-preview',
    contents: {
      parts: [
        { inlineData: { mimeType: 'image/jpeg', data: base64Image } },
        { text: userPrompt }
      ]
    },
    config: {
      systemInstruction: systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          confidence: { type: Type.STRING, enum: ['low', 'medium', 'high'] },
          hints: { type: Type.ARRAY, items: { type: Type.STRING } },
          safety_note: { type: Type.STRING }
        },
        required: ["confidence", "hints", "safety_note"]
      }
    }
  });

  const text = response.text;
  if (!text) throw new Error("No feedback generated");

  return JSON.parse(text) as PoseCorrectionResponse;
};