/**
 * LLM Worker - Handles Gemma 3:1B model inference off the main thread
 * Uses @huggingface/transformers with CPU/WASM backend
 */

let pipe = null;
let modelLoaded = false;
let loadProgress = 0;

// Import the transformers library - will be available via ESM import
import { pipeline } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@2.0.0/dist/transformers.min.js';

// Send status update to main thread
function postStatus(status, data = {}) {
    postMessage({ status, ...data });
}

// Load the Gemma model
async function loadModel() {
    try {
        postStatus('loading', { progress: 0 });
        
        pipe = await pipeline('text-generation', 'onnx-community/gemma-3-1b-it-ONNX', {
            dtype: 'q4',
            // Explicitly NOT using WebGPU - CPU/WASM only
            // device: 'cpu' is the default when not specifying
        });
        
        modelLoaded = true;
        loadProgress = 100;
        postStatus('ready', { progress: 100, model: 'gemma-3-1b-it' });
        
    } catch (error) {
        postStatus('error', { 
            error: error.message || 'Failed to load model',
            progress: loadProgress 
        });
        modelLoaded = false;
    }
}

// Generate text response
async function generateText(messages, options = {}) {
    if (!modelLoaded || !pipe) {
        throw new Error('Model not loaded');
    }
    
    const maxTokens = options.max_new_tokens || 80;
    const temperature = options.temperature || 0.7;
    const topP = options.top_p || 0.95;
    
    try {
        const result = await pipe(messages.map(m => ({
            role: m.role,
            content: m.content
        })), {
            max_new_tokens: maxTokens,
            temperature: temperature,
            top_p: topP,
            // Don't return full token sequences
            return_full_text: false
        });
        
        // Extract the generated text
        const response = result[0]?.generated_text || '';
        return response.trim();
        
    } catch (error) {
        throw new Error(error.message || 'Generation failed');
    }
}

// Handle incoming messages from main thread
self.onmessage = async (event) => {
    const { id, action, ...data } = event.data;
    
    try {
        switch (action) {
            case 'init':
                await loadModel();
                break;
                
            case 'generate':
                if (!modelLoaded) {
                    throw new Error('Model not ready. Wait for "ready" status.');
                }
                
                const response = await generateText(data.messages, data.options);
                postStatus('response', { id, response });
                break;
                
            case 'status':
                // Return current loading status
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

// Initial load attempt
loadModel();