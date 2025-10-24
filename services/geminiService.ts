
// FIX: Removed VideosOperationResponse as it is not an exported member of '@google/genai'.
import { GoogleGenAI, GenerateContentResponse, Chat, Modality, Type } from '@google/genai';
import { GroundingSource } from '../types';

let ai: GoogleGenAI;

const getAI = () => {
    if (!ai) {
        ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
    }
    return ai;
};

// --- Helper Functions ---

const fileToGenerativePart = async (file: File) => {
  const base64EncodedDataPromise = new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
    reader.readAsDataURL(file);
  });
  return {
    inlineData: { data: await base64EncodedDataPromise, mimeType: file.type },
  };
};

const extractSources = (response: GenerateContentResponse): GroundingSource[] => {
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
    if (!chunks) return [];

    return chunks.map(chunk => ({
        uri: chunk.web?.uri || chunk.maps?.uri || '',
        title: chunk.web?.title || chunk.maps?.title || 'Source',
    })).filter(source => source.uri);
};


// --- API Functions ---

export const generateText = async (prompt: string, model: 'gemini-2.5-flash' | 'gemini-flash-lite-latest' | 'gemini-2.5-pro', useThinking: boolean): Promise<GenerateContentResponse> => {
  const ai = getAI();
  return ai.models.generateContent({
    model,
    contents: prompt,
    config: {
        ...(useThinking && { thinkingConfig: { thinkingBudget: 32768 } })
    }
  });
};


export const generateWithGrounding = async (prompt: string, tool: 'googleSearch' | 'googleMaps', model: 'gemini-2.5-flash' | 'gemini-2.5-pro' = 'gemini-2.5-flash'): Promise<GenerateContentResponse> => {
  const ai = getAI();
  const config: any = {
      tools: [{ [tool]: {} }]
  };
  if (tool === 'googleMaps') {
      try {
        const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject));
        config.toolConfig = {
            retrievalConfig: {
                latLng: {
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude
                }
            }
        };
      } catch (error) {
          console.warn("Could not get user location for Maps grounding.", error);
      }
  }

  return ai.models.generateContent({
    model,
    contents: prompt,
    config
  });
};

export const analyzeFile = async (prompt: string, file: File): Promise<GenerateContentResponse> => {
    const ai = getAI();
    const filePart = await fileToGenerativePart(file);
    return ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: { parts: [filePart, { text: prompt }] },
    });
};

export const editImage = async (prompt: string, image: File): Promise<GenerateContentResponse> => {
    const ai = getAI();
    const imagePart = await fileToGenerativePart(image);
    return ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: { parts: [imagePart, { text: prompt }] },
        config: {
            responseModalities: [Modality.IMAGE],
        },
    });
};

export const generateImage = async (prompt: string, aspectRatio: '1:1' | '16:9' | '9:16' | '4:3' | '3:4'): Promise<string> => {
    const ai = getAI();
    const response = await ai.models.generateImages({
        model: 'imagen-4.0-generate-001',
        prompt,
        config: {
            numberOfImages: 1,
            outputMimeType: 'image/jpeg',
            aspectRatio,
        },
    });
    const base64ImageBytes: string = response.generatedImages[0].image.imageBytes;
    return `data:image/jpeg;base64,${base64ImageBytes}`;
};

export const generateVideo = async (prompt: string, image?: File): Promise<string> => {
    const hasApiKey = await window.aistudio.hasSelectedApiKey();
    if (!hasApiKey) {
        await window.aistudio.openSelectKey();
        // Give a moment for the key selection to propagate
        await new Promise(resolve => setTimeout(resolve, 1000));
    }
    
    // Re-initialize AI instance to pick up the new key
    ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });

    const payload: any = {
        model: 'veo-3.1-fast-generate-preview',
        prompt,
        config: {
            numberOfVideos: 1,
            resolution: '720p',
        }
    };

    if (image) {
        const imagePart = await fileToGenerativePart(image);
        payload.image = {
            imageBytes: imagePart.inlineData.data,
            mimeType: imagePart.inlineData.mimeType,
        };
        payload.config.aspectRatio = '16:9'; // Default for image animation
    } else {
        payload.config.aspectRatio = '16:9';
    }

    let operation = await ai.models.generateVideos(payload);

    while (!operation.done) {
        await new Promise(resolve => setTimeout(resolve, 10000));
        try {
            operation = await ai.operations.getVideosOperation({ operation: operation });
        } catch (e: any) {
            if (e.message.includes("Requested entity was not found")) {
                throw new Error("API key not found or invalid. Please select a valid API key.");
            }
            throw e;
        }
    }
    
    // FIX: Removed cast to VideosOperationResponse as it is not an exported type.
    const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
    if (!downloadLink) {
        throw new Error("Video generation failed or returned no URI.");
    }

    const videoResponse = await fetch(`${downloadLink}&key=${process.env.API_KEY}`);
    const videoBlob = await videoResponse.blob();
    return URL.createObjectURL(videoBlob);
};

// --- Live API Helpers ---

// FIX: Add encode function for Live API audio streaming.
export const encode = (bytes: Uint8Array): string => {
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
};

export const decode = (base64: string) => {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
}

export const decodeAudioData = async (
    data: Uint8Array,
    ctx: AudioContext,
    sampleRate: number,
    numChannels: number,
): Promise<AudioBuffer> => {
    const dataInt16 = new Int16Array(data.buffer);
    const frameCount = dataInt16.length / numChannels;
    const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

    for (let channel = 0; channel < numChannels; channel++) {
        const channelData = buffer.getChannelData(channel);
        for (let i = 0; i < frameCount; i++) {
            channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
        }
    }
    return buffer;
}
