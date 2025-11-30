const { GoogleGenerativeAI } = require('@google/generative-ai');
const geminiStore = require('../geminiStore');

class GeminiRateLimiter {
    constructor() {
        this.requests = new Map(); // Map untuk menyimpan timestamp requests per user
        this.maxRequests = 10; // Max 10 requests per menit per user
        this.timeWindow = 60 * 1000; // 1 menit dalam milliseconds
    }

    canMakeRequest(userId) {
        const now = Date.now();
        const userRequests = this.requests.get(userId) || [];

        // Hapus requests yang sudah di luar time window
        const validRequests = userRequests.filter(time => now - time < this.timeWindow);

        if (validRequests.length >= this.maxRequests) {
            return false;
        }

        // Tambahkan request baru
        validRequests.push(now);
        this.requests.set(userId, validRequests);

        return true;
    }

    getRemainingTime(userId) {
        const now = Date.now();
        const userRequests = this.requests.get(userId) || [];

        if (userRequests.length < this.maxRequests) {
            return 0;
        }

        const oldestRequest = Math.min(...userRequests);
        return Math.ceil((this.timeWindow - (now - oldestRequest)) / 1000);
    }
}

// API Key Rate Limiter - tracks rate limits per API key
class GeminiApiRateLimiter {
    constructor() {
        this.rateLimitedKeys = new Map(); // Map<apiId, {until: timestamp, reason: string}>
        this.cooldownPeriod = 30 * 60 * 1000; // 30 minutes in milliseconds
    }

    // Check if API key is currently rate limited
    isRateLimited(apiId) {
        const limitInfo = this.rateLimitedKeys.get(apiId);
        if (!limitInfo) return false;

        const now = Date.now();
        if (now >= limitInfo.until) {
            // Cooldown period has expired, remove from rate limited list
            this.rateLimitedKeys.delete(apiId);
            return false;
        }

        return true;
    }

    // Mark API key as rate limited
    markRateLimited(apiId, reason = 'Rate limit exceeded') {
        const until = Date.now() + this.cooldownPeriod;
        this.rateLimitedKeys.set(apiId, {
            until: until,
            reason: reason,
            markedAt: new Date().toISOString()
        });
        console.log(`🚫 API Key ${apiId} marked as rate limited until ${new Date(until).toISOString()} (${reason})`);
    }

    // Get remaining cooldown time for an API key
    getRemainingCooldown(apiId) {
        const limitInfo = this.rateLimitedKeys.get(apiId);
        if (!limitInfo) return 0;

        const now = Date.now();
        const remaining = Math.ceil((limitInfo.until - now) / 1000);
        return Math.max(0, remaining);
    }

    // Get all currently rate limited API keys
    getRateLimitedKeys() {
        const now = Date.now();
        const limited = [];

        for (const [apiId, info] of this.rateLimitedKeys.entries()) {
            if (now < info.until) {
                limited.push({
                    apiId,
                    reason: info.reason,
                    remainingSeconds: Math.ceil((info.until - now) / 1000),
                    until: info.until
                });
            } else {
                // Clean up expired entries
                this.rateLimitedKeys.delete(apiId);
            }
        }

        return limited;
    }

    // Clear expired rate limits
    cleanup() {
        const now = Date.now();
        for (const [apiId, info] of this.rateLimitedKeys.entries()) {
            if (now >= info.until) {
                this.rateLimitedKeys.delete(apiId);
            }
        }
    }
}

const rateLimiter = new GeminiRateLimiter();
const apiRateLimiter = new GeminiApiRateLimiter();

class GeminiService {
    async generateContent(fileName, userId = null, options = {}) {
        const startTime = Date.now();
        let success = false;
        let errorMessage = null;
        let usedApiKeys = new Set(); // Track used API keys to avoid infinite loops

        try {
            // Rate limiting check
            if (userId && !rateLimiter.canMakeRequest(userId)) {
                const remainingTime = rateLimiter.getRemainingTime(userId);
                throw new Error(`Rate limit exceeded. Coba lagi dalam ${remainingTime} detik.`);
            }

            // Get all available API keys
            const allApis = await geminiStore.getAllApis();
            if (allApis.length === 0) {
                throw new Error('Tidak ada API Gemini yang tersedia. Silakan tambahkan API key di panel admin.');
            }

            // MODEL CONFIGURATION - USING GOOGLE OFFICIAL MODEL NAME
            // Based on Google docs: https://ai.google.dev/gemini-api/docs/models/gemini
            const modelName = 'gemini-2.0-flash'; // Changed to user-specified model

            const availableModels = {
                'gemini-2.0-flash': {
                    name: 'Gemini 2.0 Flash',
                    description: 'Model utama yang digunakan untuk generate konten',
                    maxTokens: 1048576 // Placeholder, adjust if actual maxTokens for 2.0-flash are different
                },
                // Add other models if needed in the future
                'gemini-pro': { // Keeping gemini-pro as an alternative
                    name: 'Gemini Pro',
                    description: 'Model alternatif (digunakan jika gemini-2.0-flash tidak tersedia)',
                    maxTokens: 30720
                },
                'gemini-1.5-flash': { // Keeping the entry for reference if it becomes available or for specific contexts
                    name: 'Gemini 1.5 Flash',
                    description: 'Model alternatif (saat ini mungkin tidak tersedia atau memerlukan konfigurasi khusus)',
                    maxTokens: 1048576
                }
            };
            const modelInfo = availableModels[modelName];

            // Get language and prompt template
            const language = options.language || 'indonesia';
            const promptTemplates = {
                indonesia: `Berdasarkan nama file video: "${fileName}", buat konten YouTube Shorts yang SANGAT menarik, viral, dan mengundang klik.

INSTRUKSI: Jawab HANYA dengan format JSON yang valid, tanpa teks tambahan atau penjelasan. Pastikan JSON dapat di-parse langsung.

Format JSON:
{
   "title": "judul yang sangat catchy, viral, dan mengundang klik (max 100 karakter)",
   "description": "deskripsi yang menarik perhatian, memberikan gambaran singkat namun membuat penasaran, dan menyertakan ajakan bertindak (max 500 karakter)",
   "hashtags": "hingga 10 hashtag yang paling relevan, trending, dan memaksimalkan daya jangkau, dipisah dengan koma"
}

Contoh output yang benar:
{"title":"Tutorial Make Up Natural VIRAL! Dijamin Cantik Instan!","description":"Mau tampil cantik natural dalam sekejap? Ikuti tutorial ini dan lihat perbedaannya! Jangan sampai ketinggalan tips rahasianya! #Shorts #TutorialMakeUp","hashtags":"makeup,tutorial,beauty,natural,viral,makeuptutorial,cantikalami,tipsmakeup,shorts,fyp"}

Pastikan:
- Judul harus SANGAT menarik, memicu rasa ingin tahu, dan optimal untuk menarik penonton baru.
- Deskripsi harus singkat, padat, jelas, dan mendorong penonton untuk menonton atau berinteraksi.
- Hashtag harus berupa kata kunci populer, relevan, dan trending untuk meningkatkan visibilitas video.
- Gunakan bahasa Indonesia yang persuasif, natural, dan kekinian.
- Sesuaikan secara kreatif dengan isi dari nama file video.
- Output HANYA JSON yang dapat di-parse, tidak ada teks atau karakter lain di luar JSON.`,

                english: `Based on the video file name: "${fileName}", create engaging YouTube Shorts content.

INSTRUCTIONS: Respond ONLY with valid JSON format, no additional text or explanations. Ensure the JSON can be parsed directly.

JSON Format:
{
   "title": "catchy and attractive title (max 100 characters)",
   "description": "interesting description that describes the video content (max 500 characters)",
   "hashtags": "some relevant hashtags separated by commas"
}

Correct output example:
{"title":"Natural Makeup Tutorial","description":"Complete guide to natural makeup for beginners","hashtags":"makeup,tutorial,beauty,natural"}

Make sure:
- Title is catchy and click-worthy
- Description is informative but concise
- Maximum 10 relevant hashtags
- Use natural English language
- Adapt to the content from the file name
- Output ONLY JSON, no other text`,

                sunda: `Dumasar nami file video: "${fileName}", jieun konten YouTube Shorts anu narik.

INTRUKSI: Jawab HANYA jeung format JSON anu valid, tanpa téks tambahan atanapi penjelasan. Pastikeun JSON tiasa di-parse langsung.

Format JSON:
{
   "title": "judul anu catchy jeung narik (max 100 karakter)",
   "description": "deskripsi narik anu ngagambarkeun eusi video (max 500 karakter)",
   "hashtags": "sababaraha hashtag relevan dipisah koma"
}

Conto output anu bener:
{"title":"Tutorial Make Up Natural","description":"Panduan lengkap make up natural keur pamula","hashtags":"makeup,tutorial,beauty,natural"}

Pastikeun:
- Judul catchy jeung ngundang klik
- Deskripsi informatif tapi singket
- Hashtag maksimal 10, relevan jeung konten
- Paké basa Sunda anu natural
- Sesuaikeun jeung konten tina nami file
- Output HANYA JSON, euweuh téks séjén`
            };
            const prompt = promptTemplates[language] || promptTemplates.indonesia;

            // Try each API key until one works
            let lastError;
            for (const currentApi of allApis) {
                if (usedApiKeys.has(currentApi.id)) continue; // Skip already tried keys

                // Skip API keys that are currently rate limited
                if (apiRateLimiter.isRateLimited(currentApi.id)) {
                    console.log(`⏭️ Skipping API key ${currentApi.id} - currently rate limited`);
                    usedApiKeys.add(currentApi.id);
                    continue;
                }

                try {
                    console.log(`🔄 Trying API key ID: ${currentApi.id}`);
                    const apiData = currentApi;
                    const genAI = new GoogleGenerativeAI(apiData.apiKey);
                    const model = genAI.getGenerativeModel({ model: modelName });

                    // Retry logic dengan exponential backoff
                    let apiError;
                    for (let attempt = 1; attempt <= 3; attempt++) {
                        try {
                            const result = await model.generateContent(prompt);
                            const response = await result.response;
                            const text = response.text();

                            console.log('Raw Gemini response:', text);

                            // Parse JSON response
                            let content;
                            try {
                                content = JSON.parse(text);
                                console.log('Direct parse successful:', content);
                            } catch (parseError) {
                                console.log('Direct parse failed, trying regex extraction...');
                                const jsonMatch = text.match(/\{[\s\S]*?\}/);
                                if (!jsonMatch) {
                                    throw new Error('Respons tidak valid dari Gemini API - tidak ada format JSON yang benar');
                                }
                                content = JSON.parse(jsonMatch[0]);
                                console.log('Successfully extracted JSON with regex:', content);
                            }

                            // Validasi hasil
                            if (!content.title && !content.description && !content.hashtags) {
                                throw new Error('Respons kosong dari Gemini API');
                            }

                            success = true;
                            const responseTime = Date.now() - startTime;

                            // Log successful usage
                            if (userId) {
                                await geminiStore.logApiUsage(apiData.id, userId, fileName, success, null, responseTime);
                            }

                            return {
                                title: content.title || fileName,
                                description: content.description || `Video menarik: ${fileName}`,
                                tags: content.hashtags || 'viral,shorts,fyp',
                                generated: true,
                                model: modelName,
                                modelInfo: modelInfo
                            };

                        } catch (error) {
                            apiError = error;
                            console.warn(`Gemini API attempt ${attempt} failed:`, error.message);

                            // --- PERBAIKAN LOGIKA DETEKSI ERROR ---

                            // 1. Cek apakah ini error 404 (Model Not Found)
                            if (error.message.includes('404') || error.status === 404) {
                                console.error(`❌ CRITICAL ERROR: Model '${modelName}' tidak ditemukan. Cek ejaan model.`);
                                // Jangan retry, jangan mark rate limit, langsung stop loop ini atau throw error
                                throw new Error(`Model ${modelName} tidak ditemukan (404). Cek konfigurasi.`);
                            }

                            // 2. Cek Rate Limit / Quota (Logic lama Anda)
                            const isQuotaError = error.status === 429 ||
                                               error.message?.toLowerCase().includes('quota') ||
                                               error.message?.toLowerCase().includes('too many requests') ||
                                               error.message?.toLowerCase().includes('rate') ||
                                               error.message?.toLowerCase().includes('resource exhausted');

                            if (isQuotaError) {
                                console.warn(`🚫 Quota/Rate limit detected for API key. Marking as limited...`);
                                if (apiRateLimiter) {
                                    apiRateLimiter.markRateLimited(currentApi.id, 'Quota exceeded');
                                }
                                break; // Ganti ke API Key berikutnya
                            }

                            // For other errors, retry with backoff
                            if (attempt < 3) {
                                const delay = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
                                await new Promise(resolve => setTimeout(resolve, delay));
                            }
                        }
                    }

                    // If we get here, all attempts for this API key failed
                    throw apiError || new Error(`API key ${currentApi.id} failed after 3 attempts`);

                } catch (error) {
                    // API key failed - mark as used and try next API
                    usedApiKeys.add(currentApi.id);
                    lastError = error;
                    console.log(`❌ API key ${currentApi.id} failed: ${error.message}`);
                }
            }

            // If all API keys failed, throw the last error
            throw lastError || new Error('Semua API key Gemini gagal digunakan');

        } catch (error) {
            console.error('Error generating content with Gemini:', error);

            // DIRECTLY THROW ERROR - No fallback content, as requested
            throw new Error(`AI service unavailable: ${error.message}`);
        }
    }

    async validateApiKey(apiKey) {
        // Model for validation as specified by the user
        const validationModelName = 'gemini-2.0-flash';
        const testPrompt = 'hallo gemini';

        try {
            // Basic check for API key presence and type
            if (!apiKey || typeof apiKey !== 'string' || apiKey.length === 0) {
                console.log('API key is empty or not a string.');
                return false;
            }

            const genAI = new GoogleGenerativeAI(apiKey);
            const model = genAI.getGenerativeModel({ model: validationModelName });

            // Attempt to generate content with a simple prompt
            console.log(`🔄 Attempting functional validation for API key... (Model: ${validationModelName})`);
            const result = await model.generateContent(testPrompt);
            const response = await result.response;
            const text = response.text();

            // If a response is received, the key is considered valid
            if (text && text.length > 0) {
                console.log(`✅ API key functional validation successful. Response received.`);
                return true;
            } else {
                console.log(`❌ API key functional validation failed: Empty response.`);
                return false;
            }
        } catch (error) {
            console.error(`❌ API key functional validation failed: ${error.message}`);
            // Catch specific error types if needed to differentiate issues
            if (error.message.includes('404 Not Found') || error.message.includes('model is not found')) {
                console.error(`Model '${validationModelName}' not found for this API key or is unavailable.`);
            } else if (error.message.includes('API key not valid')) {
                console.error(`API key is invalid.`);
            }
            return false;
        }
    }

    // Get currently rate limited API keys
    getRateLimitedKeys() {
        return apiRateLimiter.getRateLimitedKeys();
    }

    // Check if a specific API key is rate limited
    isApiKeyRateLimited(apiId) {
        return apiRateLimiter.isRateLimited(apiId);
    }

    // Get remaining cooldown time for an API key
    getApiKeyCooldown(apiId) {
        return apiRateLimiter.getRemainingCooldown(apiId);
    }
}

module.exports = new GeminiService();
