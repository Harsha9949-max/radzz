
import React, { useState, useCallback, useRef, useEffect } from 'react';
// FIX: Removed LiveSession as it is not an exported member of '@google/genai'.
import { GoogleGenAI, GenerateContentResponse, LiveServerMessage, Modality } from '@google/genai';
import { Mode, ChatMessage, MessageAuthor, User, SavedChatSession, ChatMessageType } from './types';
import { MODES } from './constants';
import * as geminiService from './services/geminiService';
import { SparkIcon, TrashIcon, LockIcon, DownloadIcon } from './components/icons';

// --- Helper Components defined outside App ---

const Header: React.FC<{ 
    title: string; 
    user: User | null; 
    onLogout: () => void; 
    isSubscribed: boolean;
    onUpgrade: () => void;
}> = ({ title, user, onLogout, isSubscribed, onUpgrade }) => (
  <header className="w-full p-4 flex items-center justify-between border-b border-gray-800 bg-black/50 backdrop-blur-sm sticky top-0 z-20">
    <div className="flex items-center">
        <SparkIcon />
        <h1 className="text-2xl font-bold ml-2 bg-gradient-to-r from-blue-400 to-cyan-400 text-transparent bg-clip-text">
        {title}
        </h1>
    </div>
    <div className="flex items-center space-x-4">
        {!isSubscribed ? (
            <button 
                onClick={onUpgrade} 
                className="text-sm bg-gradient-to-r from-yellow-400 to-amber-500 text-black px-4 py-1.5 rounded-md font-semibold shadow-lg hover:from-yellow-500 hover:to-amber-600 transition-all transform hover:scale-105"
            >
                Upgrade
            </button>
        ) : (
            <span className="text-sm bg-gradient-to-r from-yellow-400 to-amber-500 text-black px-4 py-1.5 rounded-md font-semibold shadow-md cursor-default">
                Premium Active
            </span>
        )}
        {user && (
            <>
                <span className="text-sm text-gray-400 hidden sm:inline">{user.username}</span>
                <button onClick={onLogout} className="text-sm text-blue-400 hover:underline">Logout</button>
            </>
        )}
    </div>
  </header>
);

const SavedChatsSidebar: React.FC<{
    chats: SavedChatSession[];
    activeChatId: string | null;
    onLoad: (id: string) => void;
    onDelete: (id: string, e: React.MouseEvent) => void;
    onNew: () => void;
}> = ({ chats, activeChatId, onLoad, onDelete, onNew }) => (
  <aside className="w-full md:w-80 p-4 border-b md:border-b-0 md:border-r border-gray-800 overflow-y-auto bg-gray-900/50">
    <button onClick={onNew} className="w-full text-center mb-4 py-2 px-4 bg-blue-600 rounded-lg font-semibold hover:bg-blue-500 transition-colors">
        + New Chat
    </button>
    <h2 className="text-lg font-semibold mb-4 text-gray-300">Saved Chats</h2>
    <div className="space-y-2">
        {chats.length > 0 ? chats.sort((a,b) => b.timestamp - a.timestamp).map(chat => (
            <div key={chat.id} className={`flex items-center p-3 rounded-lg cursor-pointer group ${activeChatId === chat.id ? 'bg-blue-800/50' : 'bg-gray-800/50 hover:bg-gray-800'}`} onClick={() => onLoad(chat.id)}>
                <p className="flex-1 text-sm text-gray-300 truncate pr-2">{chat.title}</p>
                <button onClick={(e) => onDelete(chat.id, e)} className="text-gray-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity">
                    <TrashIcon />
                </button>
            </div>
        )) : (
            <div className="p-3 rounded-lg bg-gray-800/50">
                <p className="text-sm text-gray-400">No saved chats yet.</p>
            </div>
        )}
    </div>
  </aside>
);

const ChatWindow: React.FC<{ messages: ChatMessage[], isLoading: boolean, loadingMessage: string }> = ({ messages, isLoading, loadingMessage }) => {
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const getDownloadFilename = (msg: ChatMessage): string => {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      switch(msg.type) {
          case ChatMessageType.IMAGE:
              return `radzz-image-${timestamp}.jpeg`;
          case ChatMessageType.VIDEO:
              return `radzz-video-${timestamp}.mp4`;
          default:
              return `radzz-download-${timestamp}`;
      }
  }

  const renderContent = (msg: ChatMessage) => {
    switch(msg.type) {
        case ChatMessageType.IMAGE:
            return <img src={msg.content} alt="Generated content" className="rounded-lg max-w-full" />;
        case ChatMessageType.VIDEO:
            return <video src={msg.content} controls autoPlay className="rounded-lg w-full" />;
        case ChatMessageType.TEXT:
        default:
             return <div className="prose prose-invert prose-p:my-1 prose-headings:my-2" style={{maxWidth: 'none'}}>{msg.content}</div>;
    }
  }

  return (
    <div className="flex-1 p-4 overflow-y-auto">
      <div className="max-w-4xl mx-auto">
        {messages.map((msg, index) => (
          <div key={index} className={`flex my-4 ${msg.author === MessageAuthor.USER ? 'justify-end' : 'justify-start'}`}>
            <div className={`p-4 rounded-2xl max-w-xl ${msg.author === MessageAuthor.USER ? 'bg-blue-600 rounded-br-none' : 'bg-gray-800 rounded-bl-none'}`}>
              {renderContent(msg)}
              {(msg.type === ChatMessageType.IMAGE || msg.type === ChatMessageType.VIDEO) && msg.author === MessageAuthor.AI && (
                <a
                    href={msg.content}
                    download={getDownloadFilename(msg)}
                    className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 bg-gray-700/80 hover:bg-gray-700 rounded-md text-xs text-gray-200 font-semibold transition-colors"
                >
                    <DownloadIcon />
                    Download
                </a>
              )}
              {msg.sources && msg.sources.length > 0 && (
                <div className="mt-4 border-t border-gray-700 pt-2">
                  <h4 className="text-xs font-semibold text-gray-400 mb-1">Sources:</h4>
                  <ul className="list-disc list-inside text-xs">
                    {msg.sources.map((source, i) => (
                      <li key={i}><a href={source.uri} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">{source.title}</a></li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        ))}
        {isLoading && (
            <div className="flex my-4 justify-start">
                 <div className="p-4 rounded-2xl max-w-xl bg-gray-800 rounded-bl-none flex items-center space-x-3">
                    <div className="w-2 h-2 bg-blue-400 rounded-full animate-pulse delay-0"></div>
                    <div className="w-2 h-2 bg-blue-400 rounded-full animate-pulse delay-200"></div>
                    <div className="w-2 h-2 bg-blue-400 rounded-full animate-pulse delay-400"></div>
                    <span className="text-gray-300 text-sm">{loadingMessage}</span>
                 </div>
            </div>
        )}
        <div ref={messagesEndRef} />
      </div>
    </div>
  );
};

const CanvasDesigner: React.FC = () => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const contextRef = useRef<CanvasRenderingContext2D | null>(null);
    const [isDrawing, setIsDrawing] = useState(false);
    const [color, setColor] = useState('#FFFFFF');
    const [brushSize, setBrushSize] = useState(5);
    const [mode, setMode] = useState<'pencil' | 'eraser'>('pencil');

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        // For high-DPI displays
        const scale = window.devicePixelRatio || 1;
        const width = canvas.offsetWidth;
        const height = canvas.offsetHeight;
        canvas.width = width * scale;
        canvas.height = height * scale;
        
        const context = canvas.getContext('2d');
        if (!context) return;

        context.scale(scale, scale);
        context.lineCap = 'round';
        context.lineJoin = 'round';
        contextRef.current = context;
    }, []);

    useEffect(() => {
        const context = contextRef.current;
        if (context) {
            context.strokeStyle = color;
            context.lineWidth = brushSize;
            context.globalCompositeOperation = mode === 'pencil' ? 'source-over' : 'destination-out';
        }
    }, [color, brushSize, mode]);

    const getCoords = (e: React.MouseEvent | React.TouchEvent): {x: number, y: number} | null => {
        const canvas = canvasRef.current;
        if (!canvas) return null;
        
        if (e.nativeEvent instanceof MouseEvent) {
             return { x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY };
        } else if (e.nativeEvent instanceof TouchEvent && e.nativeEvent.touches.length > 0) {
            const rect = canvas.getBoundingClientRect();
             return { x: e.nativeEvent.touches[0].clientX - rect.left, y: e.nativeEvent.touches[0].clientY - rect.top };
        }
        return null;
    }

    const handleInteractionStart = (e: React.MouseEvent | React.TouchEvent) => {
        if ('touches' in e.nativeEvent) {
          e.preventDefault();
        }
        const coords = getCoords(e);
        const context = contextRef.current;
        if (!coords || !context) return;
        const { x, y } = coords;

        context.beginPath();
        context.moveTo(x, y);
        setIsDrawing(true);
    };

    const handleInteractionMove = (e: React.MouseEvent | React.TouchEvent) => {
        if ('touches' in e.nativeEvent) {
          e.preventDefault();
        }
        if (!isDrawing) return;
        const coords = getCoords(e);
        const context = contextRef.current;
        if (!coords || !context) return;
        const { x, y } = coords;
        
        context.lineTo(x, y);
        context.stroke();
    };

    const handleInteractionEnd = () => {
        const context = contextRef.current;
        if (context) {
            context.closePath();
        }
        setIsDrawing(false);
    };
    
    const clearCanvas = () => {
        const canvas = canvasRef.current;
        const context = contextRef.current;
        if(canvas && context) {
            context.clearRect(0, 0, canvas.offsetWidth, canvas.offsetHeight);
        }
    }

    return (
        <div className="p-4 bg-gray-900 rounded-lg">
             <div className="flex flex-wrap items-center gap-4 mb-4">
                <div className="flex items-center space-x-2">
                     <button 
                        onClick={() => setMode('pencil')} 
                        className={`p-2 rounded-md transition-colors ${mode === 'pencil' ? 'bg-blue-600' : 'bg-gray-800 hover:bg-gray-700'}`}
                        aria-label="Pencil"
                     >
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.5L15.232 5.232z"/></svg>
                     </button>
                      <button 
                        onClick={() => setMode('eraser')} 
                        className={`p-2 rounded-md transition-colors ${mode === 'eraser' ? 'bg-blue-600' : 'bg-gray-800 hover:bg-gray-700'}`}
                        aria-label="Eraser"
                      >
                         <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                           <path strokeLinecap="round" strokeLinejoin="round" d="M19.447 5.553a1 1 0 010 1.414L11.828 15H9v-2.828l7.553-7.553a1 1 0 011.894-.068zM5 19h14"/>
                         </svg>
                      </button>
                </div>
                <div className="flex items-center space-x-2">
                    <label htmlFor="colorPicker" className="text-sm text-gray-400">Color:</label>
                    <input id="colorPicker" type="color" value={color} onChange={(e) => setColor(e.target.value)} className="w-8 h-8 p-0 border-none rounded cursor-pointer bg-gray-800"/>
                </div>
                 <div className="flex items-center space-x-2 flex-1 min-w-[150px]">
                    <label htmlFor="brushSize" className="text-sm text-gray-400">Size:</label>
                    <input id="brushSize" type="range" min="1" max="50" value={brushSize} onChange={(e) => setBrushSize(parseInt(e.target.value))} className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-blue-500" />
                    <span className="text-sm text-gray-300 w-6 text-center">{brushSize}</span>
                </div>
                 <button 
                    onClick={clearCanvas} 
                    className="px-4 py-2 text-sm bg-red-600 hover:bg-red-500 rounded-md font-semibold transition-colors"
                >
                    Clear
                 </button>
            </div>
            <canvas
                ref={canvasRef}
                className="w-full h-96 bg-gray-800 border border-gray-700 rounded-md cursor-crosshair"
                onMouseDown={handleInteractionStart}
                onMouseMove={handleInteractionMove}
                onMouseUp={handleInteractionEnd}
                onMouseLeave={handleInteractionEnd}
                onTouchStart={handleInteractionStart}
                onTouchMove={handleInteractionMove}
                onTouchEnd={handleInteractionEnd}
            />
        </div>
    );
};


const InputArea: React.FC<{
  mode: Mode;
  onModeChange: (mode: Mode) => void;
  onSubmit: (prompt: string, file?: File, aspectRatio?: any) => void;
  isLoading: boolean;
  addMessage: (author: MessageAuthor, type: ChatMessageType, content: string, sources?: any[]) => void;
  isSubscribed: boolean;
  premiumTrialCount: number;
}> = ({ mode, onModeChange, onSubmit, isLoading, addMessage, isSubscribed, premiumTrialCount }) => {
  const [prompt, setPrompt] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [userTranscription, setUserTranscription] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'1:1' | '16:9' | '9:16' | '4:3' | '3:4'>('1:1');
  
  // FIX: Replaced non-existent LiveSession type with 'any'.
  const sessionPromiseRef = useRef<Promise<any> | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const outputAudioContextRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const currentInputTranscriptionRef = useRef('');
  const currentOutputTranscriptionRef = useRef('');


  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (prompt.trim() || file) {
      onSubmit(prompt, file || undefined, aspectRatio);
      setPrompt('');
      setFile(null);
    }
  };

  const handleLiveSessionToggle = async () => {
    if(isListening) {
        setIsListening(false);
        setUserTranscription('');
        const session = await sessionPromiseRef.current;
        session?.close();
        sessionPromiseRef.current = null;
        
        for (const source of sourcesRef.current.values()) {
            source.stop();
        }
        sourcesRef.current.clear();
        
        scriptProcessorRef.current?.disconnect();
        mediaStreamRef.current?.getTracks().forEach(track => track.stop());
        audioContextRef.current?.close();
        outputAudioContextRef.current?.close();

    } else {
        setIsListening(true);
        
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
        let nextStartTime = 0;

        outputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });

        sessionPromiseRef.current = ai.live.connect({
            model: 'gemini-2.5-flash-native-audio-preview-09-2025',
            callbacks: {
                onopen: async () => {
                    console.log('Live session opened.');
                    mediaStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true });
                    audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
                    const source = audioContextRef.current.createMediaStreamSource(mediaStreamRef.current);
                    scriptProcessorRef.current = audioContextRef.current.createScriptProcessor(4096, 1, 1);
                    scriptProcessorRef.current.onaudioprocess = (audioProcessingEvent) => {
                        const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
                        const l = inputData.length;
                        const int16 = new Int16Array(l);
                        for (let i = 0; i < l; i++) {
                            int16[i] = inputData[i] * 32768;
                        }
                        const pcmBlob = { data: geminiService.encode(new Uint8Array(int16.buffer)), mimeType: 'audio/pcm;rate=16000' };

                        sessionPromiseRef.current?.then((session) => {
                            session.sendRealtimeInput({ media: pcmBlob });
                        });
                    };
                    source.connect(scriptProcessorRef.current);
                    scriptProcessorRef.current.connect(audioContextRef.current.destination);
                },
                onmessage: async (message: LiveServerMessage) => {
                    const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
                    if (base64Audio) {
                        nextStartTime = Math.max(nextStartTime, outputAudioContextRef.current!.currentTime);
                        const audioBuffer = await geminiService.decodeAudioData(geminiService.decode(base64Audio), outputAudioContextRef.current!, 24000, 1);
                        const source = outputAudioContextRef.current!.createBufferSource();
                        source.buffer = audioBuffer;
                        source.connect(outputAudioContextRef.current!.destination);
                        source.addEventListener('ended', () => {
                            sourcesRef.current.delete(source);
                        });
                        source.start(nextStartTime);
                        nextStartTime += audioBuffer.duration;
                        sourcesRef.current.add(source);
                    }
                    
                    if (message.serverContent?.interrupted) {
                        for (const source of sourcesRef.current.values()) {
                            source.stop();
                            sourcesRef.current.delete(source);
                        }
                        nextStartTime = 0;
                    }

                    if (message.serverContent?.outputTranscription) {
                        const text = message.serverContent.outputTranscription.text;
                        currentOutputTranscriptionRef.current += text;
                    } else if (message.serverContent?.inputTranscription) {
                        const text = message.serverContent.inputTranscription.text;
                        currentInputTranscriptionRef.current += text;
                        setUserTranscription(currentInputTranscriptionRef.current);
                    }

                    if (message.serverContent?.turnComplete) {
                        const finalInput = currentInputTranscriptionRef.current.trim();
                        const finalOutput = currentOutputTranscriptionRef.current.trim();
                        
                        if (finalInput) {
                            addMessage(MessageAuthor.USER, ChatMessageType.TEXT, finalInput);
                        }
                        if (finalOutput) {
                            addMessage(MessageAuthor.AI, ChatMessageType.TEXT, finalOutput);
                        }

                        currentInputTranscriptionRef.current = '';
                        currentOutputTranscriptionRef.current = '';
                        setUserTranscription('');
                    }
                },
                onerror: (e: ErrorEvent) => { console.error('Live session error:', e); setIsListening(false); },
                onclose: () => { console.log('Live session closed.'); setIsListening(false); },
            },
            config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } } },
                inputAudioTranscription: {},
                outputAudioTranscription: {},
            },
        });
    }
  };


  return (
    <div className="p-4 border-t border-gray-800 bg-black/70 backdrop-blur-sm">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center space-x-4 mb-3">
             <label htmlFor="mode-select" className="text-sm font-medium text-gray-300">Mode:</label>
             <select 
                id="mode-select"
                value={mode.id} 
                onChange={(e) => onModeChange(MODES.find(m => m.id === e.target.value)!)}
                className="bg-gray-800 border border-gray-700 rounded-md py-1 px-3 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
                {MODES.map(m => <option key={m.id} value={m.id} disabled={m.isPremium && !isSubscribed && premiumTrialCount >= 6} className={(m.isPremium && !isSubscribed && premiumTrialCount >=6) ? 'text-gray-500' : ''}>
                    {m.title} {m.isPremium && !isSubscribed ? ' (Premium)' : ''}
                </option>)}
             </select>
             {!isSubscribed && premiumTrialCount < 6 && (
                <div className="text-xs text-yellow-400 bg-yellow-900/50 px-2 py-1 rounded-md">
                    {6 - premiumTrialCount} Premium Trial{6 - premiumTrialCount === 1 ? '' : 's'} Left
                </div>
            )}
            {mode.id === 'image' && (
                 <select 
                    value={aspectRatio} 
                    onChange={(e) => setAspectRatio(e.target.value as any)}
                    className="bg-gray-800 border border-gray-700 rounded-md py-1 px-3 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                    <option value="1:1">1:1 (Square)</option>
                    <option value="16:9">16:9 (Widescreen)</option>
                    <option value="9:16">9:16 (Vertical)</option>
                    <option value="4:3">4:3 (Standard)</option>
                    <option value="3:4">3:4 (Portrait)</option>
                 </select>
            )}
        </div>

        {mode.id === 'audio_spark' ? (
          <div className="flex flex-col items-center space-y-4">
            <div className="min-h-[2.5rem] w-full text-center text-gray-300 italic flex items-center justify-center p-2">
              {isListening ? userTranscription || 'Listening...' : mode.placeholder}
            </div>
            <button 
                onClick={handleLiveSessionToggle}
                className={`p-4 rounded-full transition-all duration-300 ${isListening ? 'bg-red-500 animate-pulse' : 'bg-blue-600 hover:bg-blue-500'}`}
                disabled={(isLoading && !isListening) || (!isSubscribed && premiumTrialCount >= 6)}
                aria-label={isListening ? 'Stop listening' : 'Start listening'}
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
              </svg>
            </button>
          </div>
        ) : mode.id === 'canvas_designer' ? (
            <CanvasDesigner />
        ) : (
          <form onSubmit={handleSubmit} className="flex items-center space-x-4">
            {mode.acceptsUpload && (
              <label className="cursor-pointer p-3 bg-gray-800 rounded-full hover:bg-gray-700 transition-colors">
                <input type="file" accept="image/*,video/*,application/pdf,.doc,.docx,.txt" className="hidden" onChange={(e) => setFile(e.target.files ? e.target.files[0] : null)} />
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
              </label>
            )}
             {file && <span className="text-sm text-gray-400 truncate max-w-xs">{file.name}</span>}
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={mode.placeholder}
              className="flex-1 bg-gray-900 border border-gray-700 rounded-full py-3 px-6 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
              disabled={isLoading}
            />
            <button type="submit" className="p-3 bg-blue-600 rounded-full hover:bg-blue-500 transition-colors disabled:bg-gray-600" disabled={isLoading || (!prompt && !file)}>
              <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 10l7-7m0 0l7 7m-7-7v18" /></svg>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};


const LoginPage: React.FC<{ onLogin: (user: User) => void }> = ({ onLogin }) => {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');

    const handleAuth = (e: React.FormEvent) => {
        e.preventDefault();
        if (username.trim() && password.trim()) {
            onLogin({ username });
        }
    }

    return (
        <div className="h-screen w-screen flex items-center justify-center bg-black">
            <div className="w-full max-w-md p-8 space-y-8 bg-gray-900 rounded-2xl shadow-lg border border-gray-800">
                <div className="text-center">
                    <h1 className="text-4xl font-bold bg-gradient-to-r from-blue-400 to-cyan-400 text-transparent bg-clip-text">Welcome to RADZZ</h1>
                    <p className="mt-2 text-gray-400">Your AI-powered friend</p>
                </div>
                <form className="space-y-6" onSubmit={handleAuth}>
                    <input 
                        type="text"
                        value={username}
                        onChange={e => setUsername(e.target.value)}
                        placeholder="Username"
                        required
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg py-3 px-4 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                     <input 
                        type="password"
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        placeholder="Password"
                        required
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg py-3 px-4 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <div className="flex space-x-4">
                        <button type="submit" className="w-full py-3 bg-blue-600 rounded-lg font-semibold hover:bg-blue-500 transition-colors">Login</button>
                        <button type="submit" className="w-full py-3 bg-gray-700 rounded-lg font-semibold hover:bg-gray-600 transition-colors">Sign Up</button>
                    </div>
                </form>
            </div>
        </div>
    )
}

const SubscriptionModal: React.FC<{ 
    onSubscribe: (plan: 'daily' | 'monthly') => void; 
    onClose: () => void; 
    trialEnded?: boolean;
}> = ({ onSubscribe, onClose, trialEnded }) => (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
        <div className="bg-gray-900 p-8 rounded-2xl shadow-lg border border-gray-800 w-full max-w-lg text-center relative">
            <button onClick={onClose} className="absolute top-4 right-4 text-gray-500 hover:text-white text-2xl leading-none">&times;</button>
            <h2 className="text-3xl font-bold mb-2 bg-gradient-to-r from-blue-400 to-cyan-400 text-transparent bg-clip-text">Upgrade to Premium</h2>
            {trialEnded && <p className="text-yellow-400 mb-4 -mt-1">Your 6 free trials have ended. Please subscribe to continue.</p>}
            <p className="text-gray-400 mb-8">Unlock all features to boost your productivity.</p>
            <div className="flex flex-col md:flex-row space-y-4 md:space-y-0 md:space-x-4">
                <div className="flex-1 bg-gray-800/50 p-6 rounded-lg border border-gray-700 flex flex-col">
                    <h3 className="text-xl font-semibold text-white">Daily Pass</h3>
                    <p className="text-5xl font-bold my-4">₹29<span className="text-lg font-normal text-gray-400">/day</span></p>
                    <p className="text-sm text-gray-400 mb-6 flex-grow">Full access for 24 hours.</p>
                    <button onClick={() => onSubscribe('daily')} className="w-full py-3 bg-blue-600 rounded-lg font-semibold hover:bg-blue-500 transition-colors">Choose Daily</button>
                </div>
                <div className="flex-1 bg-gray-800/50 p-6 rounded-lg border border-blue-500 relative flex flex-col">
                    <div className="absolute top-0 -translate-y-1/2 left-1/2 -translate-x-1/2 bg-blue-500 text-white text-xs font-bold px-3 py-1 rounded-full">MOST POPULAR</div>
                    <h3 className="text-xl font-semibold text-white">Monthly Plan</h3>
                    <p className="text-5xl font-bold my-4">₹499<span className="text-lg font-normal text-gray-400">/month</span></p>
                    <p className="text-sm text-gray-400 mb-6 flex-grow">Best value for power users.</p>
                    <button onClick={() => onSubscribe('monthly')} className="w-full py-3 bg-blue-600 rounded-lg font-semibold hover:bg-blue-500 transition-colors">Choose Monthly</button>
                </div>
            </div>
        </div>
    </div>
);


// --- Main App Component ---

const CHAT_STORAGE_KEY = 'radzz_history';
const PREMIUM_USER_STORAGE_KEY = 'radzz_premium_user';
const PREMIUM_TRIAL_COUNT_KEY = 'radzz_premium_trial_count';

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [selectedMode, setSelectedMode] = useState<Mode>(MODES[0]);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('RADZZ is thinking...');
  
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [showSubscriptionModal, setShowSubscriptionModal] = useState(false);
  const [premiumTrialCount, setPremiumTrialCount] = useState(0);

  const [savedChats, setSavedChats] = useState<SavedChatSession[]>([]);
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);
  
  const checkSubscription = () => {
      try {
        const isPremium = localStorage.getItem(PREMIUM_USER_STORAGE_KEY) === 'true';
        setIsSubscribed(isPremium);
      } catch(e) {
          console.error("Failed to check subscription", e);
          setIsSubscribed(false);
      }
  };
  
  useEffect(() => {
    checkSubscription();
    try {
        const storedChats = localStorage.getItem(CHAT_STORAGE_KEY);
        if (storedChats) {
            setSavedChats(JSON.parse(storedChats));
        }
        const storedTrialCount = localStorage.getItem(PREMIUM_TRIAL_COUNT_KEY);
        if(storedTrialCount) {
            setPremiumTrialCount(parseInt(storedTrialCount, 10) || 0);
        }
    } catch (e) {
        console.error("Failed to load data from localStorage", e);
    }
  }, []);

  const handleAutoSave = useCallback(() => {
    if (chatHistory.length === 0) return;

    if (currentChatId) {
        setSavedChats(prev => prev.map(chat => 
            chat.id === currentChatId 
            ? { ...chat, history: chatHistory, modeId: selectedMode.id, timestamp: Date.now() } 
            : chat
        ));
    } else {
        const newId = Date.now().toString();
        const firstUserMessage = chatHistory.find(m => m.author === MessageAuthor.USER)?.content || 'New Chat';
        const newChat: SavedChatSession = {
            id: newId,
            title: firstUserMessage.substring(0, 40) + (firstUserMessage.length > 40 ? '...' : ''),
            modeId: selectedMode.id,
            history: chatHistory,
            timestamp: Date.now(),
        };
        setSavedChats(prev => [...prev, newChat]);
        setCurrentChatId(newId);
    }
  }, [chatHistory, currentChatId, selectedMode.id]);

  // Debounced auto-save
  useEffect(() => {
    if (isLoading || chatHistory.length === 0) return;
    
    const timer = setTimeout(() => {
      handleAutoSave();
    }, 1500);

    return () => clearTimeout(timer);
  }, [chatHistory, isLoading, handleAutoSave]);


  useEffect(() => {
    try {
        localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(savedChats));
    } catch(e) {
        console.error("Failed to save chats to localStorage", e);
    }
  }, [savedChats]);

  useEffect(() => {
    try {
        localStorage.setItem(PREMIUM_TRIAL_COUNT_KEY, premiumTrialCount.toString());
    } catch(e) {
        console.error("Failed to save trial count to localStorage", e);
    }
  }, [premiumTrialCount]);

  const handleModeChange = (mode: Mode) => {
    if (mode.isPremium && !isSubscribed) {
        if (premiumTrialCount >= 6) {
            setShowSubscriptionModal(true);
            return;
        }
    }
    setSelectedMode(mode);
    if (currentChatId && chatHistory.length > 0) { 
        handleAutoSave(); // Save current chat before switching
        handleNewChat(); // Start a new one
        setSelectedMode(mode); // Then apply the mode
    } else {
        setSelectedMode(mode);
    }
  };
  
   const handleSubscription = (plan: 'daily' | 'monthly') => {
    const amount = plan === 'daily' ? 2900 : 49900;
    const description = plan === 'daily' ? 'RADZZ Daily Premium Pass' : 'RADZZ Monthly Premium Subscription';

    const options = {
      key: 'rzp_live_RWiiTLjtfZ3yz4',
      amount,
      currency: 'INR',
      name: 'RADZZ Premium',
      description,
      handler: (response: any) => {
        console.log('Payment successful:', response);
        localStorage.setItem(PREMIUM_USER_STORAGE_KEY, 'true');
        setIsSubscribed(true);
        setShowSubscriptionModal(false);
      },
      prefill: {
        name: currentUser?.username || 'RADZZ User',
        email: '',
      },
      theme: {
        color: '#2563EB' // Tailwind blue-600
      }
    };
    
    const rzp1 = new (window as any).Razorpay(options);
    rzp1.open();
  };

  const addMessage = (author: MessageAuthor, type: ChatMessageType, content: string, sources?: any[]) => {
    setChatHistory(prev => [...prev, { author, type, content, sources }]);
  };

  const handleNewChat = () => {
    setChatHistory([]);
    setCurrentChatId(null);
    setSelectedMode(MODES[0]);
  };
  
  const handleLoadChat = (id: string) => {
    const chatToLoad = savedChats.find(chat => chat.id === id);
    if (chatToLoad) {
        const mode = MODES.find(m => m.id === chatToLoad.modeId) || MODES[0];
        if (mode.isPremium && !isSubscribed) {
            if (premiumTrialCount >= 6) {
                setShowSubscriptionModal(true);
                return;
            }
        }
        setChatHistory(chatToLoad.history);
        setSelectedMode(mode);
        setCurrentChatId(id);
    }
  };

  const handleDeleteChat = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSavedChats(prev => prev.filter(chat => chat.id !== id));
    if (currentChatId === id) {
        handleNewChat();
    }
  };

  const handleSendMessage = useCallback(async (prompt: string, file?: File, aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4') => {
    if (isLoading) return;
    
    if (selectedMode.isPremium && !isSubscribed) {
        if (premiumTrialCount >= 6) {
            setShowSubscriptionModal(true);
            return;
        }
        setPremiumTrialCount(prev => prev + 1);
    }

    if (selectedMode.id !== 'audio_spark') {
        const userMessageContent = prompt || (file ? `File uploaded: ${file.name}`: '...');
        addMessage(MessageAuthor.USER, ChatMessageType.TEXT, userMessageContent);
    }
    setIsLoading(true);
    setLoadingMessage('RADZZ is thinking...');

    try {
        let response: GenerateContentResponse | null = null;
        let sources: any[] | undefined;

        switch (selectedMode.id) {
            case 'spark':
            case 'bolt':
            case 'network_intelligence':
            case 'study_buddy':
                if (file) {
                    response = await geminiService.analyzeFile(prompt, file);
                } else {
                    const model = selectedMode.id === 'bolt' ? 'gemini-flash-lite-latest' : selectedMode.id === 'network_intelligence' || selectedMode.id === 'study_buddy' ? 'gemini-2.5-pro' : 'gemini-2.5-flash';
                    const useThinking = selectedMode.id === 'network_intelligence' || selectedMode.id === 'study_buddy';
                    response = await geminiService.generateText(prompt, model, useThinking);
                }
                addMessage(MessageAuthor.AI, ChatMessageType.TEXT, response.text);
                break;
            
            case 'google':
            case 'maps':
            case 'deep_research':
                 if (file) {
                    response = await geminiService.analyzeFile(prompt, file);
                    sources = undefined;
                } else {
                    const tool = selectedMode.id === 'maps' ? 'googleMaps' : 'googleSearch';
                    const groundingModel = selectedMode.id === 'deep_research' ? 'gemini-2.5-pro' : 'gemini-2.5-flash';
                    response = await geminiService.generateWithGrounding(prompt, tool, groundingModel);
                    sources = response.candidates?.[0]?.groundingMetadata?.groundingChunks?.map(c => c.web || c.maps)
                        .filter(Boolean)
                        .map(s => ({ title: s.title, uri: s.uri })) || [];
                }
                addMessage(MessageAuthor.AI, ChatMessageType.TEXT, response.text, sources);
                break;
            
            case 'document_scanner':
                if (!file) {
                    addMessage(MessageAuthor.SYSTEM, ChatMessageType.TEXT, 'A file is required for this mode. Please upload a document to analyze.');
                    setIsLoading(false);
                    return;
                }
                response = await geminiService.analyzeFile(prompt, file);
                addMessage(MessageAuthor.AI, ChatMessageType.TEXT, response.text);
                break;

            case 'image_edit_auto':
                if (!file || !file.type.startsWith('image/')) {
                    addMessage(MessageAuthor.SYSTEM, ChatMessageType.TEXT, 'An image file is required for this mode. Please upload an image to edit.');
                    setIsLoading(false);
                    return;
                }
                response = await geminiService.editImage(prompt, file);
                const editedImagePart = response.candidates?.[0]?.content.parts[0];
                if (editedImagePart?.inlineData) {
                    const { data, mimeType } = editedImagePart.inlineData;
                    addMessage(MessageAuthor.AI, ChatMessageType.IMAGE, `data:${mimeType};base64,${data}`);
                } else {
                    throw new Error("No image data returned from edit.");
                }
                break;

            case 'image':
                if (file) {
                    if (!file.type.startsWith('image/')) {
                        addMessage(MessageAuthor.SYSTEM, ChatMessageType.TEXT, 'An image file is required to use the image editing feature.');
                        setIsLoading(false);
                        return;
                    }
                    response = await geminiService.editImage(prompt, file);
                    const editedImagePart = response.candidates?.[0]?.content.parts[0];
                    if (editedImagePart?.inlineData) {
                        const { data, mimeType } = editedImagePart.inlineData;
                        addMessage(MessageAuthor.AI, ChatMessageType.IMAGE, `data:${mimeType};base64,${data}`);
                    } else if (response.text) {
                         addMessage(MessageAuthor.AI, ChatMessageType.TEXT, response.text);
                    } else {
                        throw new Error("Couldn't process the image. Please try a different prompt or image.");
                    }
                } else {
                    const imageUrl = await geminiService.generateImage(prompt, aspectRatio || '1:1');
                    addMessage(MessageAuthor.AI, ChatMessageType.IMAGE, imageUrl);
                }
                break;
            
            case 'movie':
                if (!file || !file.type.startsWith('image/')) {
                    addMessage(MessageAuthor.SYSTEM, ChatMessageType.TEXT, 'An image file is required for this mode. Please upload an image to animate.');
                    setIsLoading(false);
                    return;
                }
                setLoadingMessage('Generating video... this can take a few minutes.');
                try {
                    const videoUrl = await geminiService.generateVideo(prompt, file);
                    addMessage(MessageAuthor.AI, ChatMessageType.VIDEO, videoUrl);
                } catch(e: any) {
                    if (e.message.includes("API key")) {
                       setLoadingMessage(e.message + " Retrying...");
                    }
                    throw e;
                }
                break;

            case 'video_spark':
                setLoadingMessage('Generating video... this can take a few minutes.');
                const imageFile = file?.type.startsWith('image/') ? file : undefined;
                if(file && !imageFile) {
                    addMessage(MessageAuthor.SYSTEM, ChatMessageType.TEXT, 'Please upload an image file to animate, or provide only a text prompt to generate a new video.');
                    setIsLoading(false);
                    return;
                }
                try {
                    const videoUrl = await geminiService.generateVideo(prompt, imageFile);
                    addMessage(MessageAuthor.AI, ChatMessageType.VIDEO, videoUrl);
                } catch(e: any) {
                    if (e.message.includes("API key")) {
                       setLoadingMessage(e.message + " Retrying...");
                    }
                    throw e;
                }
                break;
        }
        
    } catch (error) {
        console.error("API Error:", error);
        addMessage(MessageAuthor.SYSTEM, ChatMessageType.TEXT, `Sorry, something went wrong: ${(error as Error).message}`);
    } finally {
        setIsLoading(false);
    }
  }, [isLoading, selectedMode, isSubscribed, premiumTrialCount, addMessage]);

  if (!currentUser) {
    return <LoginPage onLogin={setCurrentUser} />;
  }

  return (
    <div className="h-screen w-screen flex flex-col md:flex-row bg-black">
      {showSubscriptionModal && <SubscriptionModal 
        onSubscribe={handleSubscription} 
        onClose={() => setShowSubscriptionModal(false)}
        trialEnded={premiumTrialCount >= 6} 
      />}
      <SavedChatsSidebar 
        chats={savedChats}
        activeChatId={currentChatId}
        onLoad={handleLoadChat}
        onDelete={handleDeleteChat}
        onNew={handleNewChat}
      />
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        <Header 
            title="RADZZ" 
            user={currentUser} 
            onLogout={() => setCurrentUser(null)} 
            isSubscribed={isSubscribed}
            onUpgrade={() => setShowSubscriptionModal(true)}
        />
        <ChatWindow messages={chatHistory} isLoading={isLoading} loadingMessage={loadingMessage} />
        <InputArea 
            mode={selectedMode} 
            onModeChange={handleModeChange} 
            onSubmit={handleSendMessage} 
            isLoading={isLoading} 
            addMessage={addMessage}
            isSubscribed={isSubscribed}
            premiumTrialCount={premiumTrialCount}
        />
      </div>
    </div>
  );
}