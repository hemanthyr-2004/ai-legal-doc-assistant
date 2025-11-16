document.addEventListener('DOMContentLoaded', () => {

    // --- GLOBAL VARIABLES ---
    const API_BASE_URL = 'http://127.0.0.1:8000';
    let currentSummaryText = '';
    let currentClauseText = '';
    let currentDocumentId = null;
    let currentLang = 'en';
    let lastTranslatedText = '';

    // --- DOM ELEMENTS ---
    const themeToggleHeader = document.getElementById('theme-toggle-header');
    const themeToggleDashboard = document.getElementById('theme-toggle-dashboard');
    // Add other element getters here if needed

    // --- THEME SWITCHER ---
    const applyTheme = (theme) => {
        if (theme === 'dark') {
            document.body.classList.add('dark-mode');
            themeToggleHeader.textContent = '☀️';
            themeToggleDashboard.textContent = '☀️';
        } else {
            document.body.classList.remove('dark-mode');
            themeToggleHeader.textContent = '🌙';
            themeToggleDashboard.textContent = '🌙';
        }
    };

    const toggleTheme = () => {
        let currentTheme = localStorage.getItem('theme');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        localStorage.setItem('theme', newTheme);
        applyTheme(newTheme);
    };

    themeToggleHeader.addEventListener('click', toggleTheme);
    themeToggleDashboard.addEventListener('click', toggleTheme);
    
    // Apply theme on initial load
    const savedTheme = localStorage.getItem('theme') || 'light';
    applyTheme(savedTheme);


    // --- AUTHENTICATION & MODALS ---
    const toggleAuthModal = (show) => {
        const modal = document.getElementById('auth-modal-overlay');
        if (show) {
            modal.style.display = 'flex';
            showLogin();
        } else {
            modal.style.display = 'none';
        }
    };

    const showSignup = () => { document.getElementById('login-form').style.display = 'none'; document.getElementById('signup-form').style.display = 'block'; }
    const showLogin = () => { document.getElementById('signup-form').style.display = 'none'; document.getElementById('login-form').style.display = 'block'; }

    const getAuthHeaders = () => {
        const token = localStorage.getItem('authToken');
        return token ? { 'Authorization': `Token ${token}` } : {};
    };

    const signup = async () => {
        const username = document.getElementById('signup-username').value;
        const password = document.getElementById('signup-password').value;
        if (!username || !password) return alert('Please enter a username and password.');
        try {
            const response = await fetch(`${API_BASE_URL}/auth/signup/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            if (!response.ok) throw new Error('Signup failed. User may already exist.');
            alert('Signup successful! Please login.');
            showLogin();
        } catch (error) {
            alert('Signup failed: ' + error.message);
        }
    };

    const login = async () => {
        const username = document.getElementById('login-username').value;
        const password = document.getElementById('login-password').value;
        if (!username || !password) return alert('Please enter a username and password.');
        try {
            const response = await fetch(`${API_BASE_URL}/auth/login/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            if (!response.ok) throw new Error('Invalid credentials.');
            const data = await response.json();
            localStorage.setItem('authToken', data.token);
            toggleAuthModal(false);
            document.getElementById('dashboard').style.display = 'block';
        } catch (error) {
            alert('Login failed: ' + error.message);
        }
    };

    const logout = () => {
        localStorage.removeItem('authToken');
        window.location.reload(); // Simplest way to reset the page
    };


    // --- CORE FEATURES ---
    const fetchAndDisplayHistory = async (docId) => {
        const historyContainer = document.getElementById('history-container');
        historyContainer.style.display = 'block';
        historyContainer.innerHTML = '<h3>Document History</h3><p>Loading...</p>';
        try {
            const response = await fetch(`${API_BASE_URL}/api/history/${docId}/`, { headers: getAuthHeaders() });
            if (!response.ok) throw new Error('Failed to fetch history');
            const historyData = await response.json();
            let historyHtml = '<h3>Document History</h3><ul>';
            historyData.forEach(item => {
                const date = new Date(item.timestamp).toLocaleString();
                historyHtml += `<li><strong>${item.action}</strong> on ${date}</li>`;
            });
            historyHtml += '</ul>';
            historyContainer.innerHTML = historyHtml;
        } catch (error) {
            historyContainer.innerHTML = '<h3>Document History</h3><p>Could not load history.</p>';
        }
    };

    const uploadFile = async () => {
        const fileInput = document.getElementById("uploadFile");
        const file = fileInput.files[0];
        if (!file) return alert("Please select a file to upload.");
        const formData = new FormData();
        formData.append("file", file);
        const summaryOutput = document.getElementById("summaryOutput");
        const pdfLinkContainer = document.getElementById("pdfLinkContainer");
        const signatureSection = document.getElementById("signature-section");
        const historyContainer = document.getElementById('history-container');
        
        summaryOutput.textContent = 'Processing... This may take a moment.';
        pdfLinkContainer.innerHTML = ''; 
        signatureSection.style.display = 'none';
        historyContainer.style.display = 'none';
        document.getElementById('download-translated-btn').style.display = 'none';
        currentDocumentId = null;
        lastTranslatedText = '';

        try {
            const response = await fetch(`${API_BASE_URL}/api/process-document/`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: formData
            });
            if (!response.ok) throw new Error(`Server error: ${response.statusText}`);
            const data = await response.json();
            if (data.error) throw new Error(data.error);
            
            currentDocumentId = data.document_id; 
            currentSummaryText = `--- SUMMARY ---\n${data.summary}\n\n--- SIMPLIFIED ---\n${data.simplified}`;
            currentLang = 'en';
            summaryOutput.textContent = currentSummaryText;
            pdfLinkContainer.innerHTML = `<a href="${API_BASE_URL}/api/download-summary/${currentDocumentId}/" target="_blank">Download Summary PDF</a>`;
            
            if (currentDocumentId) {
                signatureSection.style.display = 'block';
                document.getElementById('signature-status').textContent = '';
                fetchAndDisplayHistory(currentDocumentId);
            }
        } catch (error) {
            alert('Processing failed: ' + error.message);
            summaryOutput.textContent = 'Processing failed.';
        }
    };

    const generateClause = async () => {
        const contractTypeSelect = document.getElementById("template");
        const clauseTypeInput = document.getElementById("clauseType");
        const detailsInput = document.getElementById("clauseDetails");
        const generatedOutput = document.getElementById("generatedOutput");
        const downloadBtn = document.getElementById('download-btn');

        downloadBtn.style.display = 'none';
        const contractType = contractTypeSelect.value.trim();
        const clauseType = clauseTypeInput.value.trim();
        const details = detailsInput.value.trim();
        // 2. Basic validation (updated)
        if (!contractType || !details) {
        alert('Please enter a Contract Type and your Clause Instruction.');
        return;
       }
        generatedOutput.textContent = 'Generating clause...';
        const payload = { contract_type: contractType, clause_type: clauseType, details: details };
        
        try {
            const response = await fetch(`${API_BASE_URL}/api/generate-clause/`, {
                method: "POST",
                headers: { "Content-Type": "application/json", ...getAuthHeaders() },
                body: JSON.stringify(payload)
            });
            const data = await response.json();
            if (!response.ok) {
                const errorMessage = data.error || `Server error: ${response.statusText}`;
                throw new Error(errorMessage);
            }
            generatedOutput.textContent = data.generated_clause;
            downloadBtn.style.display = 'inline-block';
        } catch (error) {
            console.error("Clause generation failed:", error);
            generatedOutput.textContent = 'Clause generation failed. ' + error.message;
        }
    };

    const normalizeLangCode = (raw) => {
        if (!raw) return '';
        raw = raw.toString().trim();
        const m = raw.match(/\(([^)]+)\)/);
        if (m && m[1]) return m[1].trim().toLowerCase();
        return raw.toLowerCase();
    };

    const translateText = async (textType) => {
        let textToTranslate = '';
        let targetElementId = '';
        let isSummary = false;
        if (textType === 'summary') {
            textToTranslate = (currentSummaryText || document.getElementById('summaryOutput')?.textContent || '').trim();
            targetElementId = 'summaryOutput';
            isSummary = true;
        } else if (textType === 'clause') {
            textToTranslate = (currentClauseText || document.getElementById('generatedOutput')?.textContent || '').trim();
            targetElementId = 'generatedOutput';
        } else {
            return alert('Unknown text type to translate.');
        }
        if (!textToTranslate) return alert('No text available to translate.');
        const rawTarget = document.getElementById("language")?.value;
        const targetLang = normalizeLangCode(rawTarget);
        if (!['en', 'kn'].includes(targetLang)) return alert('Unsupported target language selected.');
        if (!currentLang) currentLang = 'en';
        let direction = '';
        if (currentLang === 'en' && targetLang === 'kn') {
            direction = 'en_to_kn';
        } else if (currentLang === 'kn' && targetLang === 'en') {
            direction = 'kn_to_en';
        } else if (currentLang === targetLang) {
            return alert('Text is already in the selected language.');
        } else {
            direction = (currentLang === 'kn') ? 'kn_to_en' : 'en_to_kn';
        }
        const targetElement = document.getElementById(targetElementId);
        targetElement.textContent = 'Translating...';
        try {
            const response = await fetch(`${API_BASE_URL}/api/translate/`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text: textToTranslate, direction })
            });
            const data = await response.json();
            if (data.error) throw new Error(data.error);
            targetElement.textContent = data.translated_text;
            lastTranslatedText = data.translated_text;
            if (isSummary) {
                currentSummaryText = data.translated_text;
            } else {
                currentClauseText = data.translated_text;
            }
            currentLang = targetLang;
            document.getElementById('download-translated-btn').style.display = 'inline-block';
        } catch (error) {
            alert('Translation failed: ' + error.message);
            targetElement.textContent = textToTranslate;
        }
    };


    // --- EVENT LISTENERS ---
    // Note: The theme toggle listeners are already set up globally

    // Auth modal buttons
    document.querySelector('.sign-in-btn').addEventListener('click', () => toggleAuthModal(true));
    document.querySelector('.cta-btn').addEventListener('click', () => toggleAuthModal(true));
    document.querySelector('.close-btn').addEventListener('click', () => toggleAuthModal(false));
    document.querySelector('#login-form button').addEventListener('click', login);
    document.querySelector('#signup-form button').addEventListener('click', signup);
    document.querySelector('#login-form a').addEventListener('click', showSignup);
    document.querySelector('#signup-form a').addEventListener('click', showLogin);
    
    // Dashboard buttons
    // Dashboard buttons
    document.querySelector('.logout-btn').addEventListener('click', logout);
    document.getElementById('upload-btn').addEventListener('click', uploadFile);
    document.getElementById('generate-clause-btn').addEventListener('click', generateClause);
    document.getElementById('translate-summary-btn').addEventListener('click', () => translateText('summary'));
    document.getElementById('translate-clause-btn').addEventListener('click', () => translateText('clause'));

    // -- Download button logic --
    const clauseDownloadBtn = document.getElementById('download-btn');
    if (clauseDownloadBtn) {
        const generatedOutputArea = document.getElementById('generatedOutput');
        clauseDownloadBtn.addEventListener('click', () => {
            const clauseText = generatedOutputArea.textContent;
            if (!clauseText || clauseText.includes('Generating...')) {
                return alert('No clause available to download.');
            }
            const blob = new Blob([clauseText], { type: 'text/plain' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url; a.download = 'legal-clause.txt';
            document.body.appendChild(a); a.click();
            document.body.removeChild(a); URL.revokeObjectURL(url);
        });
    }
    
    // -- Signature pad logic --
    const canvas = document.getElementById("signature-pad");
    if (canvas) {
        const signaturePad = new SignaturePad(canvas);
        const clearBtn = document.getElementById('clear-signature-btn');
        const saveBtn = document.getElementById('save-signature-btn');
        const statusText = document.getElementById('signature-status');
        const signedDownloadBtn = document.getElementById('download-signed-btn');

        clearBtn.addEventListener('click', () => {
            signaturePad.clear();
            statusText.textContent = '';
            signedDownloadBtn.style.display = 'none';
        });

        saveBtn.addEventListener('click', async () => {
            if (signaturePad.isEmpty()) return alert("Please provide a signature first.");
            if (!currentDocumentId) return alert("Please process a document before saving a signature.");
            const signatureData = signaturePad.toDataURL('image/png');
            statusText.textContent = 'Saving...';
            try {
                const response = await fetch(`${API_BASE_URL}/api/save-signature/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
                    body: JSON.stringify({ document_id: currentDocumentId, signature: signatureData })
                });
                if (!response.ok) throw new Error('Failed to save signature.');
                const data = await response.json();
                statusText.textContent = data.message;
                signaturePad.clear();
                signedDownloadBtn.style.display = 'inline-block';
                fetchAndDisplayHistory(currentDocumentId);
            } catch (error) {
                statusText.textContent = 'Error saving signature.';
                console.error('Signature save error:', error);
            }
        });

        signedDownloadBtn.addEventListener('click', () => {
            if (currentDocumentId) {
                window.location.href = `${API_BASE_URL}/api/download-signed/${currentDocumentId}/`;
            } else {
                alert('No document is active.');
            }
        });
    }

    // -- Translated download logic --
    const translatedDownloadBtn = document.getElementById('download-translated-btn');
    if (translatedDownloadBtn) {
        translatedDownloadBtn.addEventListener('click', async () => {
            const textToDownload = lastTranslatedText;
            if (!textToDownload) return alert('No translated text to download.');
            try {
                const response = await fetch(`${API_BASE_URL}/api/download-translated-pdf/`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ text: textToDownload })
                });
                if (!response.ok) throw new Error('PDF generation failed.');
                const blob = await response.blob();
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.style.display = 'none'; a.href = url;
                a.download = 'translated_summary.pdf';
                document.body.appendChild(a); a.click();
                window.URL.revokeObjectURL(url); document.body.removeChild(a);
            } catch (error) {
                alert('Error downloading PDF: ' + error.message);
            }
        });
    }
});