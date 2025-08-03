import React, { useState, useEffect, useRef } from 'react';

// Utility function for exponential backoff to handle API rate limits
const fetchWithExponentialBackoff = async (url, options, retries = 5) => {
  for (let i = 0; i < retries; i++) {
    try {
      const response = await fetch(url, options);
      if (response.status === 429) { // Too Many Requests
        const delay = Math.pow(2, i) * 1000 + Math.random() * 1000; // Exponential backoff with jitter
        console.warn(`Rate limit hit. Retrying in ${delay / 1000} seconds...`);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      if (!response.ok) {
        const errorText = await response.text();
        // Specific error message for 401 Unauthorized
        if (response.status === 401) {
          throw new Error(`Tidak Sah (401): Pastikan API Key Anda sudah benar dan aktif. (${errorText})`);
        }
        throw new Error(`HTTP error! status: ${response.status}, message: ${errorText}`);
      }
      return response;
    } catch (error) {
      if (i === retries - 1) throw error; // Rethrow if last retry
      console.error(`Fetch attempt ${i + 1} failed:`, error);
    }
  }
};


// Main App Component
const App = () => {
  // State for API Key Management
  const [apiKeysInput, setApiKeysInput] = useState(''); // Raw input from textarea
  const [apiKeys, setApiKeys] = useState([]); // Array of valid API keys
  const [showApiKeyInput, setShowApiKeyInput] = useState(false); // Toggle visibility of API key input section
  const [apiKeyError, setApiKeyError] = useState(''); // Error for API key input

  // State for research functionality
  const [selectedResearchType, setSelectedResearchType] = useState(null); // New state for selected research type
  const [query, setQuery] = useState('');
  const [uploadedImage, setUploadedImage] = useState(null); // Stores base64 image data
  const [trendingContent, setTrendingContent] = useState([]);
  const [evergreenTrends, setEvergreenTrends] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [researchError, setResearchError] = useState('');

  // State for prompt generation functionality
  const [customPromptInstructions, setCustomPromptInstructions] = useState(''); // New state for custom prompt instructions
  const [vectorColorOption, setVectorColorOption] = useState('Full color'); // 'Hitam putih', 'Full color'
  const [vectorIconSetOption, setVectorIconSetOption] = useState('1'); // '1', '2', '6', '9'
  const [numberOfPrompts, setNumberOfPrompts] = useState('1'); // '1', '5', '10', '20', '30', '50'
  const [generatedPrompts, setGeneratedPrompts] = useState([]);
  const [isGeneratingPrompts, setIsGeneratingPrompts] = useState(false);
  const [promptGenerationError, setPromptGenerationError] = useState('');
  const [copyButtonText, setCopyButtonText] = useState('Salin Prompt'); // New state for copy button text

  // Ref for the hidden file input
  const fileInputRef = useRef(null);

  // Load API keys from localStorage on component mount
  useEffect(() => {
    const storedApiKeys = localStorage.getItem('geminiApiKeys');
    if (storedApiKeys) {
      const parsedKeys = JSON.parse(storedApiKeys);
      setApiKeys(parsedKeys);
      setApiKeysInput(parsedKeys.join('\n')); // Set textarea value from stored keys
    }
  }, []);

  // Handle saving API keys to localStorage
  const handleSaveApiKeys = () => {
    const keys = apiKeysInput.split('\n').map(key => key.trim()).filter(key => key !== '');
    if (keys.length === 0) {
      setApiKeyError('Harap masukkan setidaknya satu API Key.');
      return;
    }
    setApiKeys(keys);
    localStorage.setItem('geminiApiKeys', JSON.stringify(keys));
    setApiKeyError('');
    setShowApiKeyInput(false); // Hide input after saving
  };

  // Handle clearing API keys from localStorage
  const handleClearApiKeys = () => {
    setApiKeys([]);
    setApiKeysInput('');
    localStorage.removeItem('geminiApiKeys');
    setApiKeyError('');
  };

  // Function to get a random API key
  const getRandomApiKey = () => {
    if (apiKeys.length === 0) {
      setResearchError('Tidak ada API Key yang tersedia. Harap masukkan API Key Anda di bagian "Pengaturan Kunci API Gemini".');
      return null;
    }
    const randomIndex = Math.floor(Math.random() * apiKeys.length);
    return apiKeys[randomIndex];
  };

  // Handle image file selection
  const handleImageUpload = (event) => {
    const file = event.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setUploadedImage(reader.result); // Base64 string
      };
      reader.readAsDataURL(file);
    } else {
      setUploadedImage(null);
    }
  };

  // Handle image paste from clipboard
  const handleImagePaste = (event) => {
    const items = (event.clipboardData || event.originalEvent.clipboardData).items;
    for (const item of items) {
      if (item.type.indexOf('image') !== -1) {
        const blob = item.getAsFile();
        if (blob) { // Ensure blob is not null
          const reader = new FileReader();
          reader.onloadend = () => {
            setUploadedImage(reader.result); // Base64 string
          };
          reader.readAsDataURL(blob);
          return;
        }
      }
    }
  };

  // Trigger file input click
  const triggerFileUpload = () => {
    fileInputRef.current.click();
  };

  // Function to clear the text input
  const clearTextInput = () => {
    setQuery('');
  };

  useEffect(() => {
    // Add paste listener to the document body
    document.body.addEventListener('paste', handleImagePaste);
    return () => {
      document.body.removeEventListener('paste', handleImagePaste);
    };
  }, []); // Run once on mount

  // Function to handle the AI research request
  const handleResearch = async () => {
    if (!selectedResearchType) {
      setResearchError('Harap pilih jenis konten visual terlebih dahulu (Video, Image, atau Vector).');
      return;
    }

    if (!query.trim() && !uploadedImage) {
      setResearchError('Harap masukkan topik riset teks atau unggah gambar.');
      return;
    }

    const apiKey = getRandomApiKey();
    if (!apiKey) {
      setIsLoading(false);
      return; // Error message already set by getRandomApiKey
    }

    setIsLoading(true);
    setResearchError('');
    setTrendingContent([]);
    setEvergreenTrends([]);
    setGeneratedPrompts([]); // Clear previous prompts when new research starts
    setCopyButtonText('Salin Prompt'); // Reset copy button text

    let chatHistory = [];
    let parts = [];
    let promptText = `Generate a JSON object with two arrays: 'trending' and 'evergreen'.
    The 'trending' array should contain 5 trending content ideas of type '${selectedResearchType}'.
    The 'evergreen' array should contain 3 evergreen content ideas of type '${selectedResearchType}'.
    Each idea object in both arrays must have the following properties:
    'type': (string, e.g., 'Video', 'Photo', 'Vector')
    'trend': (string, a short description of the trend)
    'keywords': (string, comma-separated relevant keywords)
    'source': (string, simulated source like 'Simulated Adobe Stock', 'Simulated Google Trends', 'Simulated Freepik', 'Simulated TikTok Trends', 'Simulated Artist Hub', 'Simulated Shutterstock', 'Simulated Unsplash')
    Ensure the response is a valid JSON object.`;

    if (query.trim()) {
      promptText += ` Analyze the following text query: "${query}".`;
    }
    if (uploadedImage) {
      promptText += ` Analyze the uploaded image for visual trends and ideas.`;
    }

    parts.push({ text: promptText });

    if (uploadedImage) {
      const mimeType = uploadedImage.split(';')[0].split(':')[1];
      const base64Data = uploadedImage.split(',')[1];
      parts.push({
        inlineData: {
          mimeType: mimeType,
          data: base64Data
        }
      });
    }

    chatHistory.push({ role: "user", parts: parts });

    // Payload for the Gemini API request for research
    const payload = {
      contents: chatHistory,
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            trending: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  type: { "type": "STRING" },
                  trend: { "type": "STRING" },
                  keywords: { "type": "STRING" },
                  source: { "type": "STRING" }
                },
                required: ["type", "trend", "keywords", "source"]
              }
            },
            evergreen: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  type: { "type": "STRING" },
                  trend: { "type": "STRING" },
                  keywords: { "type": "STRING" },
                  source: { "type": "STRING" }
                },
                required: ["type", "trend", "keywords", "source"]
              }
            }
          },
          required: ["trending", "evergreen"]
        }
      }
    };

    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;

    try {
      // Fetch text-based research data
      const response = await fetchWithExponentialBackoff(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const result = await response.json();

      if (result.candidates && result.candidates.length > 0 &&
        result.candidates[0].content && result.candidates[0].content.parts &&
        result.candidates[0].content.parts.length > 0) {
        const jsonString = result.candidates[0].content.parts[0].text;
        const parsedData = JSON.parse(jsonString);

        setTrendingContent(parsedData.trending || []);
        setEvergreenTrends(parsedData.evergreen || []);

      } else {
        setResearchError('Gagal mendapatkan hasil riset. Format respons tidak terduga.');
        console.error('Unexpected API response structure for research:', result);
      }
    } catch (err) {
      setResearchError(`Terjadi kesalahan saat melakukan riset: ${err.message}.`);
      console.error('Error during AI research:', err);
    } finally {
      setIsLoading(false);
    }
  };

  // Function to handle prompt generation
  const handleGeneratePrompts = async () => {
    if (!selectedResearchType) {
      setPromptGenerationError('Harap lakukan riset terlebih dahulu.');
      return;
    }

    if (trendingContent.length === 0 && evergreenTrends.length === 0) {
      setPromptGenerationError('Harap lakukan riset terlebih dahulu untuk mendapatkan data tren.');
      return;
    }

    const apiKey = getRandomApiKey();
    if (!apiKey) {
      setIsGeneratingPrompts(false);
      return; // Error message already set by getRandomApiKey
    }

    setIsGeneratingPrompts(true);
    setPromptGenerationError('');
    setGeneratedPrompts([]);
    setCopyButtonText('Salin Prompt'); // Reset copy button text

    let promptForAI = `Generate ${numberOfPrompts} distinct English prompts for a ${selectedResearchType} asset.
    Each prompt should be at least 70 words long.
    The prompts should be highly detailed, creative, and inspired by the following research topics and trends.
    Focus on commercially viable stock content.
    Crucially, ensure that NO TEXT IS PRESENT IN THE GENERATED IMAGE/VIDEO/VECTOR.
    Original research query: '${query}'.
    Trending content ideas: ${JSON.stringify(trendingContent)}.
    Evergreen content ideas: ${JSON.stringify(evergreenTrends)}.
    `;

    // Add custom prompt instructions if provided
    if (customPromptInstructions.trim()) {
      promptForAI += `
      Additional instructions/style for prompts: "${customPromptInstructions.trim()}".`;
    }

    if (selectedResearchType === 'Vector') {
      promptForAI += `
      For 'Vector' prompts:
      - Color preference: '${vectorColorOption}'.
      - Icon set preference: '${vectorIconSetOption}' (meaning ${vectorIconSetOption} vectors on one canvas, if applicable).
      `;
      // Removed the hardcoded background instruction as per user request
      // promptForAI += `- IMPORTANT: The background MUST BE PURE WHITE (RGB 255, 255, 255).`;
    }

    promptForAI += `
    Return the prompts as a JSON array of strings, like ["Prompt 1 text...", "Prompt 2 text...", ...].`;

    let chatHistory = [{ role: "user", parts: [{ text: promptForAI }] }];

    const payload = {
      contents: chatHistory,
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "ARRAY",
          items: { "type": "STRING" }
        }
      }
    };

    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;

    try {
      const response = await fetchWithExponentialBackoff(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const result = await response.json();

      if (result.candidates && result.candidates.length > 0 &&
        result.candidates[0].content && result.candidates[0].content.parts &&
        result.candidates[0].content.parts.length > 0) {
        const jsonString = result.candidates[0].content.parts[0].text;
        const parsedPrompts = JSON.parse(jsonString);
        setGeneratedPrompts(parsedPrompts || []);
      } else {
        setPromptGenerationError('Gagal menghasilkan prompt. Format respons tidak terduga.');
        console.error('Unexpected API response structure for prompt generation:', result);
      }
    } catch (err) {
      setPromptGenerationError(`Terjadi kesalahan saat menghasilkan prompt: ${err.message}.`);
      console.error('Error during prompt generation:', err);
    } finally {
      setIsGeneratingPrompts(false);
    }
  };

  // Function to copy generated prompts to clipboard
  const handleCopyPrompts = () => {
    const promptsText = generatedPrompts.join('\n'); // Join with single line break
    if (promptsText) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = promptsText;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        setCopyButtonText('Berhasil Disalin!'); // Change button text on success
        setTimeout(() => {
          setCopyButtonText('Salin Prompt'); // Revert text after 2 seconds
        }, 2000);
      } catch (err) {
        console.error('Failed to copy prompts: ', err);
        // Using a custom modal/message box instead of alert()
        setPromptGenerationError('Gagal menyalin prompt. Silakan salin secara manual.');
      }
    }
  };


  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 font-sans text-gray-800 flex flex-col items-center justify-center p-4 sm:p-6 md:p-8">
      {/* Main content area, centered with modern styling */}
      <main className="w-full max-w-4xl bg-white shadow-xl rounded-2xl p-6 mb-8 transform transition-all duration-300 hover:shadow-2xl">
        <h2 className="text-3xl sm:text-4xl font-extrabold text-gray-900 mb-8 text-center bg-clip-text text-transparent bg-gradient-to-r from-green-600 to-blue-600">
          Riset AI Tren Konten Visual
        </h2>

        {/* API Key Input Section */}
        <section className="mb-6 p-4 bg-yellow-50 rounded-lg border border-yellow-200 shadow-sm">
          <button
            onClick={() => setShowApiKeyInput(!showApiKeyInput)}
            className="w-full flex justify-between items-center text-left text-lg font-semibold text-yellow-800 focus:outline-none"
          >
            <span>Pengaturan Kunci API Gemini {apiKeys.length > 0 && `(${apiKeys.length} kunci tersimpan)`}</span>
            <svg className={`w-5 h-5 transition-transform duration-300 ${showApiKeyInput ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
          </button>
          {showApiKeyInput && (
            <div className="mt-4">
              <label htmlFor="api-keys" className="block text-gray-700 text-sm font-bold mb-2">
                Masukkan Gemini API Key Anda (satu per baris):
              </label>
              <textarea
                id="api-keys"
                className="w-full p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-yellow-500 focus:border-transparent transition duration-200 resize-y min-h-[100px]"
                placeholder="Paste API Key Anda di sini (misal: AIzaSy...)"
                value={apiKeysInput}
                onChange={(e) => setApiKeysInput(e.target.value)}
              ></textarea>
              {apiKeyError && (
                <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-2 rounded relative mt-2 text-sm" role="alert">
                  {apiKeyError}
                </div>
              )}
              <div className="flex gap-2 mt-3">
                <button
                  onClick={handleSaveApiKeys}
                  className="bg-yellow-600 text-white px-5 py-2 rounded-lg font-semibold shadow-md hover:bg-yellow-700 transition duration-200"
                >
                  Simpan Kunci API
                </button>
                <button
                  onClick={handleClearApiKeys}
                  className="bg-gray-400 text-white px-5 py-2 rounded-lg font-semibold shadow-md hover:bg-gray-500 transition duration-200"
                >
                  Hapus Kunci API
                </button>
              </div>
            </div>
          )}
        </section>

        {/* --- Start of New Alur --- */}
        {/* A. Pilih Jenis Riset */}
        <div className="mb-4">
          <label className="block text-gray-700 text-base font-bold mb-2">Pilih Jenis Riset:</label>
          <div className="flex flex-wrap gap-3">
            <button
              className={`px-5 py-2 rounded-full font-semibold transition duration-200 transform hover:scale-105 ${selectedResearchType === 'Video' ? 'bg-blue-600 text-white shadow-lg' : 'bg-gray-200 text-gray-800 hover:bg-gray-300'}`}
              onClick={() => {
                setSelectedResearchType('Video');
                // Clear old results when type is changed
                setTrendingContent([]);
                setEvergreenTrends([]);
              }}
            >
              Video
            </button>
            <button
              className={`px-5 py-2 rounded-full font-semibold transition duration-200 transform hover:scale-105 ${selectedResearchType === 'Image' ? 'bg-blue-600 text-white shadow-lg' : 'bg-gray-200 text-gray-800 hover:bg-gray-300'}`}
              onClick={() => {
                setSelectedResearchType('Image');
                // Clear old results when type is changed
                setTrendingContent([]);
                setEvergreenTrends([]);
              }}
            >
              Image
            </button>
            <button
              className={`px-5 py-2 rounded-full font-semibold transition duration-200 transform hover:scale-105 ${selectedResearchType === 'Vector' ? 'bg-blue-600 text-white shadow-lg' : 'bg-gray-200 text-gray-800 hover:bg-gray-300'}`}
              onClick={() => {
                setSelectedResearchType('Vector');
                // Clear old results when type is changed
                setTrendingContent([]);
                setEvergreenTrends([]);
              }}
            >
              Vector
            </button>
          </div>
        </div>

        {/* B. AI Research Input Section */}
        <div className="flex flex-col gap-4 mb-6">
          <div className="relative flex-grow">
            <input
              type="text"
              className="w-full p-3 pr-10 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent transition duration-200"
              placeholder="Masukkan topik riset teks Anda (misal: 'video drone alam', 'ilustrasi abstrak')"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyPress={(e) => {
                  if (e.key === 'Enter') {
                      handleResearch();
                  }
              }}
            />
            {query && (
              <button
                onClick={clearTextInput}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 focus:outline-none"
                title="Hapus Teks"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
              </button>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-4">
            <button
              onClick={triggerFileUpload}
              className="bg-gray-200 text-gray-800 px-6 py-3 rounded-lg font-semibold shadow-md hover:bg-gray-300 transition duration-200 flex items-center justify-center sm:w-1/2"
            >
              <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"></path></svg>
              Unggah Gambar
            </button>
            <input
              type="file"
              accept="image/*"
              ref={fileInputRef}
              onChange={handleImageUpload}
              className="hidden"
            />
            <div className="flex items-center justify-center border-2 border-dashed border-gray-300 rounded-lg p-6 text-center text-gray-500 cursor-pointer hover:border-green-500 transition duration-200 relative flex-grow sm:w-1/2"
                  onDrop={(e) => { e.preventDefault(); handleImageUpload({ target: { files: e.dataTransfer.files } }); }}
                  onDragOver={(e) => e.preventDefault()}
                  onPaste={handleImagePaste}
            >
              {uploadedImage ? (
                <div className="relative">
                  <img src={uploadedImage} alt="Uploaded Preview" className="max-h-48 rounded-lg shadow-md" />
                  <button
                    onClick={(e) => { e.stopPropagation(); setUploadedImage(null); }}
                    className="absolute top-2 right-2 bg-red-500 text-white rounded-full p-1 hover:bg-red-600 transition duration-200"
                    title="Hapus Gambar"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                  </button>
                </div>
              ) : (
                <span>Seret & Lepas Gambar di Sini, atau Tempel dari Clipboard</span>
              )}
            </div>
          </div>
          <button
            onClick={handleResearch}
            className={`bg-gradient-to-r from-green-500 to-green-600 text-white px-6 py-3 rounded-lg font-semibold shadow-md hover:from-green-600 hover:to-green-700 transition duration-200 transform hover:scale-105 ${isLoading || !selectedResearchType || apiKeys.length === 0 ? 'opacity-70 cursor-not-allowed' : ''}`}
            disabled={isLoading || !selectedResearchType || apiKeys.length === 0}
          >
            {isLoading ? (
              <div className="flex items-center justify-center">
                <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                Meriset...
              </div>
            ) : (
              'Mulai Riset AI'
            )}
          </button>
        </div>
        {/* --- End of New Alur --- */}

        {researchError && (
          <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative mb-6 shadow-sm" role="alert">
            <strong className="font-bold">Error Riset:</strong>
            <span className="block sm:inline"> {researchError}</span>
          </div>
        )}

        {/* Display Trending Content Results */}
        {(trendingContent.length > 0 || evergreenTrends.length > 0) && (
          <div className="mb-8">
            <h3 className="text-2xl font-semibold text-gray-900 mb-4">Hasil Riset Tren Konten untuk {selectedResearchType}</h3>
            {trendingContent.length > 0 && (
              <>
                <h4 className="text-lg font-medium text-gray-800 mb-3">Tren Sedang Naik Daun:</h4>
                <div className="overflow-x-auto mb-6">
                  <table className="min-w-full bg-white border border-gray-200 rounded-lg shadow-sm">
                    <thead>
                      <tr className="bg-gray-100 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                        <th className="py-3 px-4 border-b">Tipe</th>
                        <th className="py-3 px-4 border-b">Tren</th>
                        <th className="py-3 px-4 border-b">Kata Kunci</th>
                        <th className="py-3 px-4 border-b">Sumber</th>
                      </tr>
                    </thead>
                    <tbody>
                      {trendingContent.map((item, index) => (
                        <tr key={index} className="hover:bg-blue-50 transition duration-150 ease-in-out">
                          <td className="py-3 px-4 border-b text-sm text-gray-700">{item.type}</td>
                          <td className="py-3 px-4 border-b text-sm text-gray-700">{item.trend}</td>
                          <td className="py-3 px-4 border-b text-sm text-gray-700">{item.keywords}</td>
                          <td className="py-3 px-4 border-b text-sm text-blue-600">{item.source}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {evergreenTrends.length > 0 && (
              <>
                <h4 className="text-lg font-medium text-gray-800 mb-3">Tren Evergreen (Selalu Dicari):</h4>
                <div className="overflow-x-auto">
                  <table className="min-w-full bg-white border border-gray-200 rounded-lg shadow-sm">
                    <thead>
                      <tr className="bg-gray-100 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                        <th className="py-3 px-4 border-b">Tipe</th>
                        <th className="py-3 px-4 border-b">Tren</th>
                        <th className="py-3 px-4 border-b">Kata Kunci</th>
                        <th className="py-3 px-4 border-b">Sumber</th>
                      </tr>
                    </thead>
                    <tbody>
                      {evergreenTrends.map((item, index) => (
                        <tr key={index} className="hover:bg-blue-50 transition duration-150 ease-in-out">
                          <td className="py-3 px-4 border-b text-sm text-gray-700">{item.type}</td>
                          <td className="py-3 px-4 border-b text-sm text-gray-700">{item.trend}</td>
                          <td className="py-3 px-4 border-b text-sm text-gray-700">{item.keywords}</td>
                          <td className="py-3 px-4 border-b text-sm text-blue-600">{item.source}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        {/* Prompt Generation Section - Appears only after research results are available */}
        {(trendingContent.length > 0 || evergreenTrends.length > 0) && (
          <section className="bg-white shadow-lg rounded-xl p-6 border-t-4 border-green-500 mt-8">
            <h3 className="text-2xl font-semibold text-gray-900 mb-4">Generator Prompt AI untuk {selectedResearchType}</h3>

            {/* New: Custom Prompt Instructions Input */}
            <div className="mb-6">
              <label htmlFor="custom-prompt-instructions" className="block text-gray-700 text-base font-bold mb-2">
                Ketentuan/Gaya Prompt Tambahan (Opsional):
              </label>
              <textarea
                id="custom-prompt-instructions"
                className="w-full p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition duration-200 resize-y min-h-[80px]"
                placeholder="Misal: 'flat vector, background putih', 'gaya sinematik, warna hangat', 'dengan ekspresi gembira'"
                value={customPromptInstructions}
                onChange={(e) => setCustomPromptInstructions(e.target.value)}
              ></textarea>
            </div>

            {/* A. Pilih Jumlah Prompt */}
            <div className="mb-6">
              <label className="block text-gray-700 text-base font-bold mb-2">Pilih Jumlah Prompt:</label>
              <div className="flex flex-wrap gap-3">
                {['1', '5', '10', '20', '30', '50'].map(num => (
                  <button
                    key={num}
                    className={`px-5 py-2 rounded-full font-semibold transition duration-200 transform hover:scale-105 ${numberOfPrompts === num ? 'bg-blue-600 text-white shadow-lg' : 'bg-gray-200 text-gray-800 hover:bg-gray-300'}`}
                    onClick={() => setNumberOfPrompts(num)}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>

            {/* Vector Options (conditional rendering) */}
            {selectedResearchType === 'Vector' && (
              <div className="mb-4 p-4 bg-blue-50 rounded-lg border border-blue-200 shadow-inner">
                <label className="block text-blue-800 text-base font-bold mb-3">Opsi Vector:</label>
                <div className="mb-4">
                  <span className="block text-gray-700 text-sm font-semibold mb-2">Warna:</span>
                  <div className="flex gap-3">
                    <button
                      className={`px-4 py-2 rounded-full font-semibold transition duration-200 transform hover:scale-105 ${vectorColorOption === 'Hitam putih' ? 'bg-purple-600 text-white shadow-md' : 'bg-gray-200 text-gray-800 hover:bg-gray-300'}`}
                      onClick={() => setVectorColorOption('Hitam putih')}
                    >
                      Hitam Putih
                    </button>
                    <button
                      className={`px-4 py-2 rounded-full font-semibold transition duration-200 transform hover:scale-105 ${vectorColorOption === 'Full color' ? 'bg-purple-600 text-white shadow-md' : 'bg-gray-200 text-gray-800 hover:bg-gray-300'}`}
                      onClick={() => setVectorColorOption('Full color')}
                    >
                      Full Color
                    </button>
                  </div>
                </div>
                <div>
                  <span className="block text-gray-700 text-sm font-semibold mb-2">Set Icon (jumlah vector dalam 1 canvas):</span>
                  <div className="flex flex-wrap gap-3">
                    {['1', '2', '6', '9'].map(num => (
                      <button
                        key={num}
                        className={`px-4 py-2 rounded-full font-semibold transition duration-200 transform hover:scale-105 ${vectorIconSetOption === num ? 'bg-purple-600 text-white shadow-md' : 'bg-gray-200 text-gray-800 hover:bg-gray-300'}`}
                        onClick={() => setVectorIconSetOption(num)}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Generate Prompts Button */}
            <button
              onClick={handleGeneratePrompts}
              className={`w-full bg-gradient-to-r from-green-500 to-teal-600 text-white px-6 py-3 rounded-lg font-bold text-lg shadow-lg hover:from-green-600 hover:to-teal-700 transition duration-200 transform hover:scale-105 ${isGeneratingPrompts || apiKeys.length === 0 ? 'opacity-70 cursor-not-allowed' : ''}`}
              disabled={isGeneratingPrompts || apiKeys.length === 0}
            >
              {isGeneratingPrompts ? (
                <div className="flex items-center justify-center">
                  <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  Menghasilkan Prompt...
                </div>
              ) : (
                'Generate Prompt'
              )}
            </button>

            {promptGenerationError && (
              <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative mt-4 shadow-sm" role="alert">
                <strong className="font-bold">Error Generator Prompt:</strong>
                <span className="block sm:inline"> {promptGenerationError}</span>
              </div>
            )}

            {/* Generated Prompts Display */}
            {generatedPrompts.length > 0 && (
              <div className="mt-8 p-4 bg-gray-50 rounded-lg border border-gray-200 shadow-inner">
                <h4 className="text-lg font-medium text-gray-800 mb-3">Prompt yang Dihasilkan:</h4>
                <textarea
                  readOnly
                  value={generatedPrompts.join('\n')}
                  className="w-full p-4 border border-gray-300 rounded-lg bg-white text-gray-800 font-mono text-sm resize-y min-h-[200px] focus:outline-none focus:ring-2 focus:ring-blue-500 transition duration-200"
                  rows={Math.min(generatedPrompts.length * 5, 20)} // Adjust rows based on number of prompts, max 20
                ></textarea>
                <button
                  onClick={handleCopyPrompts}
                  className="mt-4 bg-gradient-to-r from-indigo-500 to-purple-600 text-white px-6 py-2 rounded-lg font-semibold shadow-md hover:from-indigo-600 hover:to-purple-700 transition duration-200 transform hover:scale-105"
                >
                  {copyButtonText} {/* Dynamic text for copy button */}
                </button>
              </div>
            )}
          </section>
        )}

        {/* Developer Credit */}
        <div className="mt-10 text-center text-gray-500 text-sm">
          Developed by <a href="https://github.com/achnfldw" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">@achnfldw</a>
        </div>
      </main>
    </div>
  );
};

export default App;
