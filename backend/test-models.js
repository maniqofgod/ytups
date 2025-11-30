const { GoogleGenerativeAI } = require('@google/generative-ai');

// Test API Key from user
const API_KEY = 'AIzaSyDZKm4U1STZg_l4z-XmZWeBnN41nhR0jQ8';

// Models to test - ordered from most likely to work to alternatives
const modelsToTest = [
    // TRY DIFFERENT MODEL NAMES TO FIND WORKING ONE
    'gemini-1.5-flash',     // Current attempt - still failing
    'models/gemini-pro',    // Classic Gemini Pro - usually works
    'models/gemini-pro-1.5', // Gemini Pro 1.5 - might be different endpoint
    'models/gemini-1.0-pro', // Gemini 1.0 Pro - older but stable
    'gemini-pro'            // Try without models/ prefix
];

const testPrompt = 'Say "Hello World"';

async function testModel(modelName, apiKey) {
    console.log(`\n🔍 Testing model: ${modelName}`);

    try {
        const genAI = new GoogleGenerativeAI(apiKey);

        // Some models need different initialization
        let model;
        if (modelName.includes('text-bison') || modelName.includes('chat-bison')) {
            // PaLM models (legacy)
            model = genAI.getGenerativeModel({
                model: modelName,
                generationConfig: {
                    temperature: 0.1,
                    topP: 1,
                    maxOutputTokens: 256,
                }
            });
        } else {
            // Gemini models
            model = genAI.getGenerativeModel({ model: modelName });
        }

        console.log('📡 Sending request...');
        const result = await model.generateContent(testPrompt);

        if (result && result.response) {
            const response = await result.response;
            const text = response.text();
            console.log('✅ SUCCESS!');
            console.log('📝 Response:', text);
            return { model: modelName, status: 'SUCCESS', response: text };
        } else {
            console.log('❌ Empty response');
            return { model: modelName, status: 'EMPTY_RESPONSE' };
        }

    } catch (error) {
        console.log('❌ ERROR:', error.message);

        if (error.message.includes('404') && error.message.includes('not found')) {
            return { model: modelName, status: 'MODEL_NOT_FOUND', error: error.message };
        } else if (error.message.includes('403') || error.message.includes('CONSUMER_SUSPENDED')) {
            return { model: modelName, status: 'API_SUSPENDED', error: error.message };
        } else if (error.message.includes('429') || error.message.includes('quota')) {
            return { model: modelName, status: 'QUOTA_EXCEEDED', error: error.message };
        } else {
            return { model: modelName, status: 'UNKNOWN_ERROR', error: error.message };
        }
    }
}

async function testAllModels() {
    console.log('🚀 Starting Model Testing with API Key:');
    console.log(API_KEY.substring(0, 20) + '...');
    console.log('\n⏳ Testing each model...\n');

    const results = [];
    const successfulModels = [];
    const failedModels = [];

    for (const modelName of modelsToTest) {
        const result = await testModel(modelName, API_KEY);
        results.push(result);

        if (result.status === 'SUCCESS') {
            successfulModels.push(modelName);
        } else {
            failedModels.push(modelName);
        }

        // Wait 2 seconds between tests to avoid rate limits
        await new Promise(resolve => setTimeout(resolve, 2000));
    }

    // Summary
    console.log('\n📊 TEST RESULTS SUMMARY');
    console.log('=' .repeat(50));
    console.log(`✅ WORKING MODELS (${successfulModels.length}):`);
    successfulModels.forEach(model => console.log(`   • ${model}`));

    console.log(`\n❌ FAILED MODELS (${failedModels.length}):`);
    failedModels.forEach(model => console.log(`   • ${model}`));

    console.log('\n📋 RECOMMENDATIONS:');

    if (successfulModels.length > 0) {
        console.log('🎯 PRIMARY MODELS TO USE:');
        successfulModels.slice(0, 2).forEach(model => console.log(`   • ${model}`));

        console.log('\n💡 INTEGRATION NOTES:');
        console.log('   • Add the working models to your application');
        console.log('   • Use primary model as default');
        console.log('   • Implement fallback to secondary model if primary fails');
        console.log('\n🔧 UPDATE APPLICATION:');
        console.log('   • Change default model in backend/services/geminiService.js');
        console.log('   • Update geminiStore.js availableModels if needed');
        console.log('   • Restart application to use new model');
    } else {
        console.log('🚨 NO WORKING MODELS FOUND');
        console.log('   • Check if API key is valid');
        console.log('   • Verify Google Cloud project billing/quota');
        console.log('   • Try with different API key');
        console.log('   • Consider using a different AI service');
    }

    return { results, successfulModels, failedModels };
}

// Run the test
if (require.main === module) {
    testAllModels().then(() => {
        console.log('\n🏁 Model testing completed!');
        process.exit(0);
    }).catch(error => {
        console.error('Fatal error:', error);
        process.exit(1);
    });
}

module.exports = { testAllModels, testModel };
