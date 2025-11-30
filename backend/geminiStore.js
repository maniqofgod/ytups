const fs = require('fs').promises;
const path = require('path');

const DB_PATH = path.join(__dirname, 'db.json');

class GeminiPromptManager {
    static getPromptTemplates() {
        return {
            default: `Berdasarkan nama file video: "{fileName}", buat konten YouTube Shorts yang menarik dengan format JSON berikut:
{
    "title": "judul yang catchy dan menarik (max 100 karakter)",
    "description": "deskripsi menarik yang menggambarkan konten video (max 500 karakter)",
    "hashtags": "beberapa hashtag relevan dipisah dengan koma"
}

Pastikan:
- Judul catchy dan mengundang klik
- Deskripsi informatif tapi singkat
- Hashtag maksimal 10, relevan dengan konten
- Gunakan bahasa Indonesia yang natural
- Sesuaikan dengan konten dari nama file

Jika nama file dalam bahasa Inggris, tetap gunakan bahasa Indonesia untuk output.`,

            detailed: `Berdasarkan nama file video: "{fileName}", buat konten YouTube yang sangat detail dan engaging dengan format JSON berikut:
{
    "title": "judul yang sangat menarik dan SEO-friendly (max 100 karakter)",
    "description": "deskripsi lengkap dan menarik yang menggambarkan konten video dengan detail (max 5000 karakter)",
    "hashtags": "10-15 hashtag yang sangat relevan dan trending, dipisah dengan koma"
}

Persyaratan khusus:
- Judul harus mengandung kata kunci utama dari nama file
- Deskripsi harus mencakup: pengantar menarik, deskripsi konten, call-to-action, dan kata kunci terkait
- Hashtag harus mencakup: kata kunci utama, kata kunci terkait, trending topics, dan brand hashtags
- Gunakan bahasa Indonesia yang profesional dan engaging
- Optimasi untuk algoritma YouTube dan SEO

Jika nama file dalam bahasa Inggris, tetap gunakan bahasa Indonesia untuk output.`,

            short_form: `Berdasarkan nama file video: "{fileName}", buat konten YouTube Shorts/ TikTok yang super catchy dengan format JSON berikut:
{
    "title": "judul pendek yang sangat menarik dan viral (max 60 karakter)",
    "description": "deskripsi super singkat tapi bikin penasaran (max 200 karakter)",
    "hashtags": "5-8 hashtag yang sedang trending untuk Shorts/TikTok, dipisah dengan koma"
}

Fokus pada:
- Judul harus sangat catchy dan memancing klik
- Deskripsi harus membuat orang langsung ingin nonton
- Hashtag harus yang lagi trending di platform Shorts/TikTok
- Gunakan bahasa Indonesia gaul yang kekinian
- Buat konten yang relatable dan shareable

Jika nama file dalam bahasa Inggris, tetap gunakan bahasa Indonesia untuk output.`,

            educational: `Berdasarkan nama file video: "{fileName}", buat konten edukasi yang informatif dengan format JSON berikut:
{
    "title": "judul edukatif yang jelas dan menarik (max 100 karakter)",
    "description": "penjelasan detail tentang konten edukasi (max 1000 karakter)",
    "hashtags": "hashtag edukasi dan pembelajaran yang relevan, dipisah dengan koma"
}

Buat konten yang:
- Judul harus langsung menjelaskan manfaat yang didapat pemirsa
- Deskripsi harus mencakup: apa yang akan dipelajari, siapa target audience, dan manfaat praktis
- Sertakan call-to-action untuk like, comment, dan subscribe
- Gunakan bahasa Indonesia yang mudah dipahami semua kalangan
- Tambahkan nilai edukasi yang tinggi

Jika nama file dalam bahasa Inggris, tetap gunakan bahasa Indonesia untuk output.`
        };
    }

    static getPrompt(template = 'default', fileName) {
        const templates = this.getPromptTemplates();
        return templates[template]?.replace('{fileName}', fileName) || templates.default.replace('{fileName}', fileName);
    }
}

class GeminiModelManager {
    static getAvailableModels() {
        return {
            'gemini-1.5-flash': {
                name: 'Gemini 1.5 Flash',
                description: 'Model cepat dan efisien untuk response singkat',
                maxTokens: 8192
            },
            'gemini-1.5-pro': {
                name: 'Gemini 1.5 Pro',
                description: 'Model powerful untuk konten yang lebih kompleks',
                maxTokens: 32768
            }
        };
    }

    static getModel(modelName = 'gemini-1.5-flash') {
        const models = this.getAvailableModels();
        return models[modelName] || models['gemini-1.5-flash'];
    }
}

// Export helper classes untuk digunakan di routes
class GeminiStore {
    async getAllApis() {
        try {
            const data = await fs.readFile(DB_PATH, 'utf8');
            const db = JSON.parse(data);
            return db.geminiApis || [];
        } catch (error) {
            console.error('Error reading Gemini APIs:', error);
            return [];
        }
    }

    async addApi(apiKey) {
        try {
            const data = await fs.readFile(DB_PATH, 'utf8');
            const db = JSON.parse(data);

            if (!db.geminiApis) {
                db.geminiApis = [];
            }

            // Cek batas maksimal 50 API keys
            if (db.geminiApis.length >= 50) {
                throw new Error('Sudah mencapai batas maksimal 50 API key. Hapus sebagian API key lama sebelum menambahkan yang baru.');
            }

            // Synchronous validation before adding
            const validationService = require('./services/geminiService');
            const isValid = await validationService.validateApiKey(apiKey);

            if (!isValid) {
                throw new Error('API key tidak valid dan tidak akan ditambahkan.');
            }

            const newApi = {
                id: Date.now(),
                apiKey: apiKey,
                createdAt: new Date().toISOString(),
                status: 'active' // Langsung aktif karena sudah divalidasi
            };

            db.geminiApis.push(newApi);

            await fs.writeFile(DB_PATH, JSON.stringify(db, null, 2));

            console.log(`API key ${newApi.id} successfully added and validated as active.`);
            return newApi;
        } catch (error) {
            console.error('Error adding Gemini API:', error);
            throw error;
        }
    }

    async bulkAddApis(apiKeysText) {
        try {
            // Parse bulk input: Pisah berdasarkan newline, comma, atau space
            const apiKeys = apiKeysText
                .split(/[\n,\s]+/)
                .map(key => key.trim())
                .filter(key => key.length > 0 && key.length > 10); // Basic filter

            if (apiKeys.length === 0) {
                throw new Error('Tidak ada API key yang valid untuk ditambahkan');
            }

            // Cek total API keys yang sudah ada
            const existingApis = await this.getAllApis();
            const totalCurrentApis = existingApis.length;

            if (totalCurrentApis >= 50) {
                throw new Error('Sudah mencapai batas maksimal 50 API key. Hapus sebagian API key lama sebelum menambahkan yang baru.');
            }

            const validationService = require('./services/geminiService');
            const results = [];
            const validApis = [];

            // Validasi satu per satu dulu
            for (const apiKey of apiKeys) {
                try {
                    // Cek apakah key sudah ada
                    if (existingApis.some(api => api.apiKey === apiKey)) {
                        results.push({
                            apiKey: apiKey.substring(0, 10) + '...',
                            status: 'duplicate',
                            message: 'API key sudah ada di database'
                        });
                        continue;
                    }

                    // Validasi API key dengan Gemini
                    console.log(`Validating API key: ${apiKey.substring(0, 10)}...`);
                    const isValid = await validationService.validateApiKey(apiKey);

                    if (isValid) {
                        validApis.push(apiKey);
                        results.push({
                            apiKey: apiKey.substring(0, 10) + '...',
                            status: 'valid',
                            message: 'API key valid dan siap ditambahkan'
                        });
                    } else {
                        results.push({
                            apiKey: apiKey.substring(0, 10) + '...',
                            status: 'invalid',
                            message: 'API key tidak valid, tidak ditambahkan'
                        });
                    }

                    // Delay untuk menghindari rate limiting (ditambah lebih lama)
                    await new Promise(resolve => setTimeout(resolve, 5000));
                } catch (error) {
                    results.push({
                        apiKey: apiKey.substring(0, 10) + '...',
                        status: 'error',
                        message: `Error validasi: ${error.message}`
                    });
                }
            }

            // Hitung berapa yang bisa ditambahkan (hanya yang valid)
            const availableSlots = 50 - totalCurrentApis;
            const apisToAdd = validApis.slice(0, availableSlots);

            if (validApis.length > availableSlots) {
                results.push({
                    apiKey: 'SYSTEM',
                    status: 'warning',
                    message: `Hanya ${availableSlots} API key valid yang bisa ditambahkan (batas maksimal 50 tercapai)`
                });
            }

            // Tambahkan yang valid ke database
            const addedApis = [];
            for (const apiKey of apisToAdd) {
                try {
                    const newApi = await this._addValidatedApi(apiKey);
                    addedApis.push({ id: newApi.id, apiKey: apiKey.substring(0, 10) + '...' });
                } catch (error) {
                    console.error(`Error adding validated API key:`, error);
                    results.push({
                        apiKey: apiKey.substring(0, 10) + '...',
                        status: 'error',
                        message: `Gagal menambah ke database: ${error.message}`
                    });
                }
            }

            const finalCount = await this.getAllApis();
            const summary = {
                totalInput: apiKeys.length,
                validKeys: validApis.length,
                invalidKeys: results.filter(r => r.status === 'invalid').length,
                duplicatedKeys: results.filter(r => r.status === 'duplicate').length,
                addedToDB: addedApis.length,
                totalInDB: finalCount.length,
                maxLimit: 50,
                availableSlots: 50 - finalCount.length,
                mode: 'with_validation',
                results: results
            };

            return summary;
        } catch (error) {
            console.error('Error bulk adding Gemini APIs:', error);
            throw error;
        }
    }

    async _addValidatedApi(apiKey) {
        // Private method untuk menambah API key yang sudah divalidasi (status active langsung)
        try {
            const data = await fs.readFile(DB_PATH, 'utf8');
            const db = JSON.parse(data);

            if (!db.geminiApis) {
                db.geminiApis = [];
            }

            const newApi = {
                id: Date.now() + Math.random(), // Pastikan unique ID
                apiKey: apiKey,
                createdAt: new Date().toISOString(),
                status: 'active', // Langsung aktif karena sudah divalidasi
                lastChecked: new Date().toISOString()
            };

            db.geminiApis.push(newApi);

            await fs.writeFile(DB_PATH, JSON.stringify(db, null, 2));
            return newApi;
        } catch (error) {
            console.error('Error adding validated Gemini API:', error);
            throw error;
        }
    }

    async _addApiWithoutValidation(apiKey) {
        // Private method untuk bulk insert tanpa validation segera (digunakan untuk addApi biasa)
        try {
            const data = await fs.readFile(DB_PATH, 'utf8');
            const db = JSON.parse(data);

            if (!db.geminiApis) {
                db.geminiApis = [];
            }

            const newApi = {
                id: Date.now() + Math.random(), // Pastikan unique ID
                apiKey: apiKey,
                createdAt: new Date().toISOString(),
                status: 'pending'
            };

            db.geminiApis.push(newApi);

            await fs.writeFile(DB_PATH, JSON.stringify(db, null, 2));
            return newApi;
        } catch (error) {
            console.error('Error adding Gemini API without validation:', error);
            throw error;
        }
    }

    async validateBulkApis(apisToValidate) {
        const validationService = require('./services/geminiService');

        for (const api of apisToValidate) {
            try {
                const isValid = await validationService.validateApiKey(api.apiKey);
                await this.updateApiStatus(api.id, isValid ? 'active' : 'invalid');
                console.log(`Bulk validation: API key ${api.id} - ${isValid ? 'VALID' : 'INVALID'}`);
            } catch (error) {
                console.error(`Bulk validation failed for API key ${api.id}:`, error);
                await this.updateApiStatus(api.id, 'error');
            }

            // Delay antara validasi untuk menghindari rate limit
            await new Promise(resolve => setTimeout(resolve, 2000));
        }
    }

    async deleteApi(id) {
        try {
            const data = await fs.readFile(DB_PATH, 'utf8');
            const db = JSON.parse(data);

            if (!db.geminiApis) {
                return false;
            }

            const initialLength = db.geminiApis.length;
            // Use same robust ID comparison logic as getApiById and updateApiStatus
            db.geminiApis = db.geminiApis.filter(api => {
                // Try exact match first
                if (api.id === id) return false; // Keep (don't delete)

                // Try string comparison for float IDs
                if (typeof id === 'string' && typeof api.id === 'string') {
                    return api.id !== id; // Keep if not matching
                }

                // Try number comparison for integer IDs
                if (typeof id === 'number' && typeof api.id === 'number') {
                    return api.id !== id; // Keep if not matching
                }

                // Try string-number cross comparison
                return String(api.id) !== String(id); // Keep if not matching
            });

            if (db.geminiApis.length < initialLength) {
                console.log(`Successfully deleted API with ID: ${id} (Type: ${typeof id})`);
                await fs.writeFile(DB_PATH, JSON.stringify(db, null, 2));
                return true;
            }

            console.log(`API with ID: ${id} not found for deletion (Type: ${typeof id})`);
            return false;
        } catch (error) {
            console.error('Error deleting Gemini API:', error, 'ID:', id, 'Type:', typeof id);
            throw error;
        }
    }

    async getApiById(id) {
        try {
            const apis = await this.getAllApis();
            // Handle both integer and float ID comparison
            return apis.find(api => {
                // Try exact match first
                if (api.id === id) return true;

                // Try string comparison for float IDs
                if (typeof id === 'string' && typeof api.id === 'string') {
                    return api.id === id;
                }

                // Try number comparison for integer IDs
                if (typeof id === 'number' && typeof api.id === 'number') {
                    return api.id === id;
                }

                // Try string-number cross comparison
                return String(api.id) === String(id);
            }) || null;
        } catch (error) {
            console.error('Error getting Gemini API by ID:', error, 'Type:', typeof id);
            return null;
        }
    }

    async getRandomApi() {
        try {
            const apis = await this.getAllApis();
            // Filter hanya API yang aktif (status 'active')
            const activeApis = apis.filter(api => api.status === 'active');
            if (activeApis.length === 0) {
                return null;
            }
            const randomIndex = Math.floor(Math.random() * activeApis.length);
            return activeApis[randomIndex];
        } catch (error) {
            console.error('Error getting random Gemini API:', error);
            return null;
        }
    }

    async logApiUsage(apiId, userId, fileName, success, errorMessage = null, responseTime = null) {
        try {
            const data = await fs.readFile(DB_PATH, 'utf8');
            const db = JSON.parse(data);

            if (!db.geminiUsage) {
                db.geminiUsage = [];
            }

            const usageLog = {
                id: Date.now(),
                apiId: apiId,
                userId: userId,
                fileName: fileName,
                success: success,
                errorMessage: errorMessage,
                responseTime: responseTime,
                timestamp: new Date().toISOString()
            };

            db.geminiUsage.push(usageLog);

            // Keep only last 1000 logs to prevent database from growing too large
            if (db.geminiUsage.length > 1000) {
                db.geminiUsage = db.geminiUsage.slice(-1000);
            }

            await fs.writeFile(DB_PATH, JSON.stringify(db, null, 2));
        } catch (error) {
            console.error('Error logging Gemini API usage:', error);
        }
    }

    async getUsageStats() {
        try {
            const data = await fs.readFile(DB_PATH, 'utf8');
            const db = JSON.parse(data);

            const usage = db.geminiUsage || [];
            const last24h = usage.filter(log => {
                const logTime = new Date(log.timestamp);
                const now = new Date();
                return (now - logTime) < (24 * 60 * 60 * 1000); // 24 jam
            });

            const totalRequests = usage.length;
            const successfulRequests = usage.filter(log => log.success).length;
            const failedRequests = totalRequests - successfulRequests;
            const successRate = totalRequests > 0 ? (successfulRequests / totalRequests * 100).toFixed(2) : 0;

            const recentRequests = last24h.length;
            const recentSuccessRate = recentRequests > 0 ?
                (last24h.filter(log => log.success).length / recentRequests * 100).toFixed(2) : 0;

            return {
                totalRequests,
                successfulRequests,
                failedRequests,
                successRate: `${successRate}%`,
                recentRequests,
                recentSuccessRate: `${recentSuccessRate}%`,
                averageResponseTime: this.calculateAverageResponseTime(usage)
            };
        } catch (error) {
            console.error('Error getting usage stats:', error);
            return null;
        }
    }

    async updateApiStatus(apiId, status) {
        try {
            const data = await fs.readFile(DB_PATH, 'utf8');
            const db = JSON.parse(data);

            if (!db.geminiApis) {
                return false;
            }

            // Handle both integer and float ID comparison (same logic as getApiById)
            const apiIndex = db.geminiApis.findIndex(api => {
                // Try exact match first
                if (api.id === apiId) return true;

                // Try string comparison for float IDs
                if (typeof apiId === 'string' && typeof api.id === 'string') {
                    return api.id === apiId;
                }

                // Try number comparison for integer IDs
                if (typeof apiId === 'number' && typeof api.id === 'number') {
                    return api.id === apiId;
                }

                // Try string-number cross comparison
                return String(api.id) === String(apiId);
            });

            if (apiIndex !== -1) {
                db.geminiApis[apiIndex].status = status;
                db.geminiApis[apiIndex].lastChecked = new Date().toISOString();
                await fs.writeFile(DB_PATH, JSON.stringify(db, null, 2));
                return true;
            }

            return false;
        } catch (error) {
            console.error('Error updating API status:', error, 'ID:', apiId, 'Type:', typeof apiId);
            return false;
        }
    }

    async retryInvalidApis() {
        try {
            const apis = await this.getAllApis();
            const invalidApis = apis.filter(api => api.status === 'invalid' || api.status === 'error');

            if (invalidApis.length === 0) {
                return { message: 'Tidak ada API invalid untuk diperiksa ulang' };
            }

            const validationService = require('./services/geminiService');
            const results = [];

            for (const api of invalidApis) {
                try {
                    const isValid = await validationService.validateApiKey(api.apiKey);
                    await this.updateApiStatus(api.id, isValid ? 'active' : 'invalid');
                    results.push({
                        apiId: api.id,
                        status: isValid ? 'active' : 'invalid',
                        apiKeyPreview: api.apiKey.substring(0, 10) + '...'
                    });
                } catch (error) {
                    results.push({
                        apiId: api.id,
                        status: 'error',
                        error: error.message,
                        apiKeyPreview: api.apiKey.substring(0, 10) + '...'
                    });
                }

                // Delay untuk menghindari rate limiting
                await new Promise(resolve => setTimeout(resolve, 2000));
            }

            return {
                totalChecked: invalidApis.length,
                results: results
            };
        } catch (error) {
            console.error('Error retrying invalid APIs:', error);
            throw error;
        }
    }

    async bulkAddWithoutValidation(apiKeysText) {
        try {
            // Parse bulk input: Pisah berdasarkan newline, comma, atau space
            const apiKeys = apiKeysText
                .split(/[\n,\s]+/)
                .map(key => key.trim())
                .filter(key => key.length > 0 && key.length > 10); // Basic filter

            if (apiKeys.length === 0) {
                throw new Error('Tidak ada API key yang valid untuk ditambahkan');
            }

            // Cek total API keys yang sudah ada
            const existingApis = await this.getAllApis();
            const totalCurrentApis = existingApis.length;

            if (totalCurrentApis >= 50) {
                throw new Error('Sudah mencapai batas maksimal 50 API key. Hapus sebagian API key lama sebelum menambahkan yang baru.');
            }

            const results = [];
            const addedApis = [];

            // Cek duplikat dan batas, tapi tidak validasi
            const availableSlots = 50 - totalCurrentApis;
            const keysToAdd = apiKeys.slice(0, availableSlots);

            if (apiKeys.length > availableSlots) {
                results.push({
                    apiKey: 'SYSTEM',
                    status: 'warning',
                    message: `Hanya ${availableSlots} API key yang bisa ditambahkan (batas maksimal 50 tercapai)`
                });
            }

            for (const apiKey of keysToAdd) {
                try {
                    // Cek apakah key sudah ada
                    if (existingApis.some(api => api.apiKey === apiKey)) {
                        results.push({
                            apiKey: apiKey.substring(0, 10) + '...',
                            status: 'duplicate',
                            message: 'API key sudah ada di database'
                        });
                        continue;
                    }

                    // Langsung tambah dengan status pending (akan divalidasi nanti via retry)
                    const addedApi = await this._addApiWithoutValidation(apiKey);
                    addedApis.push({ id: addedApi.id, apiKey: apiKey.substring(0, 10) + '...' });

                    results.push({
                        apiKey: apiKey.substring(0, 10) + '...',
                        status: 'pending',
                        message: 'Ditambahkan tanpa validasi (gunakan retry untuk memverifikasi)'
                    });
                } catch (error) {
                    results.push({
                        apiKey: apiKey.substring(0, 10) + '...',
                        status: 'error',
                        message: `Gagal menambah ke database: ${error.message}`
                    });
                }
            }

            const finalCount = await this.getAllApis();
            const summary = {
                totalInput: apiKeys.length,
                addedToDB: addedApis.length,
                skippedDuplicates: results.filter(r => r.status === 'duplicate').length,
                totalInDB: finalCount.length,
                maxLimit: 50,
                availableSlots: 50 - finalCount.length,
                mode: 'without_validation',
                results: results
            };

            return summary;
        } catch (error) {
            console.error('Error bulk adding APIs without validation:', error);
            throw error;
        }
    }

    calculateAverageResponseTime(usage) {
        const validTimes = usage.filter(log => log.responseTime).map(log => log.responseTime);
        if (validTimes.length === 0) return 0;
        return (validTimes.reduce((sum, time) => sum + time, 0) / validTimes.length).toFixed(0);
    }
}

// Export helper classes untuk digunakan di routes
module.exports.GeminiPromptManager = GeminiPromptManager;
module.exports.GeminiModelManager = GeminiModelManager;

module.exports = new GeminiStore();
