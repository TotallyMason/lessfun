/**
 * LLM Worker - Handles Gemma 3:1B model inference off the main thread
 * Uses @xenova/transformers (browser-friendly) with CPU backend
 * Downloads and runs ONNX model directly in the browser
 */

let pipeline = null;
let modelLoaded = false;
let loadProgress = 0;
let loadingStarted = false;

// Send status update to main thread
function postStatus(status, data = {}) {
    postMessage({ status, ...data });
}

// Load the Gemma model using transformers.js
async function loadModel() {
    try {
        postStatus('loading', { progress: 0 });
        
        // Import transformers.js from CDN (browser-friendly ONNX runtime)
        const { pipeline: pl, AutoTokenizer } = await import('https://cdn.jsdelivr.net/npm/@xenova/transformers@1.2.0/dist/transformers.min.js');
        
        postStatus('loading', { progress: 10 });
        
        const modelId = 'onnx-community/gemma-3-1b-it-ONNX';
        
        // Initialize tokenizer first
        postStatus('loading', { progress: 20 });
        const tokenizer = await AutoTokenizer.fromPretrained(modelId);
        
        postStatus('loading', { progress: 40 });
        
        // Create pipeline with CPU-only settings
        pipeline = await pl('text-generation', modelId, {
            dtype: 'q4',  // 4-bit quantization
            device: 'cpu',  // Explicit CPU only
            max_new_tokens: 80,
            temperature: 0.7,
            top_p: 0.95,
            // Progress callback for loading
        });
        
        modelLoaded = true;
        loadProgress = 100;
        
        postStatus('ready', { 
            progress: 100, 
            model: 'gemma-3-1b-it',
            tokenizer: tokenizer
        });
        
    } catch (error) {
        const errorMsg = error.message || 'Failed to load model';
        postStatus('error', { 
            error: errorMsg,
            progress: loadProgress 
        });
        modelLoaded = false;
    }
}

// Fallback dialogue for when model isn't ready
function getRandomFallbackDialogue() {
    const fallbacks = [
        "Hello there! The city is bustling today.",
        "I've got some business to attend to, sorry.",
        "The neon lights are beautiful tonight, aren't they?",
        "Watch out for the rain - it's been coming down hard.",
        "You look like someone who appreciates good style.",
        "There's a great food stall down the street, try it!",
        "The skyline looks incredible from up here.",
        "I heard there's a new club opening near the docks.",
        "Take care, the streets can be dangerous at night.",
        "Nice weather we're having - for now."
    ];
    return fallbacks[Math.floor(Math.random() * fallbacks.length)];
}

// Generate response from messages
async function generateResponse(messages, options = {}) {
    if (!pipeline) throw new Error('Pipeline not initialized');
    
    // Format messages into prompt
    const systemPrompt = messages.find(m => m.role === 'system')?.content || 
        'You are an NPC in a cyberpunk city game called Vespera.';
    const userMessage = messages.find(m => m.role === 'user')?.content || 
        'Hello, what do you want to say?';
    
    // Combine into a simple prompt format
    const prompt = `${systemPrompt}\n\nNPC: Hello there!\nPlayer: ${userMessage}\nNPC:`;
    
    const result = await pipeline(prompt, {
        max_new_tokens: options.max_new_tokens || 80,
        temperature: options.temperature || 0.7,
        top_p: options.top_p || 0.95,
        repetition_penalty: 1.1,
        // Stop at certain tokens
        stop: ['\nPlayer:', 'User:', '###']
    });
    
    // Extract and clean the response
    let text = result[0]?.generated_text || '';
    
    // Remove the prompt prefix from response
    const lastNpcIndex = text.lastIndexOf('NPC:');
    if (lastNpcIndex !== -1) {
        text = text.substring(lastNpcIndex + 4).trim();
    }
    
    // Clean up the response
    text = text
        .split('\n')[0]  // Take first line
        .replace(/^[^a-zA-Z]*\s*/, '')  // Remove leading non-letters and whitespace
        .replace(/\s+$/, '')  // Trim trailing
        .substring(0, 150);  // Max 150 chars
    
    return text;
}

// Handle incoming messages from main thread
self.onmessage = async (event) => {
    const { id, action, ...data } = event.data;
    
    try {
        switch (action) {
            case 'init':
            case 'auto':
                // Auto-init starts loading, explicit init also notifies
                if (!modelLoaded && !loadingStarted) {
                    loadingStarted = true;
                    await loadModel();
                }
                if (action === 'init') {
                    postStatus('ready', { 
                        progress: loadProgress,
                        model: 'gemma-3-1b-it'
                    });
                }
                break;
                
            case 'generate':
                if (!modelLoaded || !pipeline) {
                    postStatus('response', { 
                        id, 
                        response: getRandomFallbackDialogue() 
                    });
                    return;
                }
                
                const { messages, options = {} } = data;
                const response = await generateResponse(messages, options);
                postStatus('response', { id, response });
                break;
                
            case 'status':
                postMessage({
                    status: 'status',
                    loaded: modelLoaded,
                    progress: loadProgress
                });
                break;
                
            default:
                postStatus('error', { error: 'Unknown action: ' + action });
        }
    } catch (error) {
        postStatus('error', { id, error: error.message });
    }
};

// Start automatic loading when worker is created (after short delay for init to be set up)
setTimeout(function() {
    if (!loadingStarted) {
        self.postMessage({ action: 'auto' });
    }
}, 100);