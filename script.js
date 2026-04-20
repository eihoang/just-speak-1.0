// ===== DOM ELEMENTS =====
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const resetBtn = document.getElementById('resetBtn');
const statusLight = document.getElementById('statusLight');
const statusText = document.getElementById('statusText');
const statusDetail = document.getElementById('statusDetail');
const fillerCountEl = document.getElementById('fillerCount');
const durationEl = document.getElementById('duration');
const transcriptEl = document.getElementById('transcript');

// ===== STATE VARIABLES =====
let fillerWords = ['um', 'umm', 'uh', 'you know', 'so', 'well', 'basically'];
let fillerCount = 0;
let isListening = false;
let startTime = null;
let timerInterval = null;
let wordCount = 0;
let currentSpeed = 0;
let currentScene = 'flat';
let lastInterimText = ''; // Track last interim text to avoid recounting
let smoothedSpeed = 0; // For smoothing WPM display
let currentAnimationDuration = 6; // Default duration

// Animation frame tracking for ball position
let animationFrameId = null;
let animationStartTime = null;
let terrainCoordinates = {}; // Store parsed terrain paths: {sceneName: [[x,y], ...]}
let ballVisualX = 100; // Fixed X position of ball in viewport

// Speech Recognition
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;

// ===== INITIALIZATION =====
function init() {
    console.log('🚀 JustSpeak Prototype Initialized');
    
    // Check browser support
    if (!SpeechRecognition) {
        showError('Speech recognition not supported in this browser. Please use Chrome or Edge.');
        startBtn.disabled = true;
        return;
    }
    
    // Initialize speech recognition
    recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';
    recognition.maxAlternatives = 3; // Get multiple interpretations
    
    // Setup event listeners
    setupEventListeners();
    updateDisplay();
    
    // Pause animation initially
    pauseTerrainAnimation();
    
    // Parse terrain paths for position tracking
    parseTerrainPaths();
}

// ===== TERRAIN PATH PARSING =====
function parseTerrainPaths() {
    // Parse SVG path data for each terrain type
    const terrainMap = {
        'bumpySlowTerrain': 'M 0 160 L 100 155 L 200 160 L 300 155 L 400 160 L 500 155 L 600 160 L 700 155 L 800 160 L 900 155 L 1000 160 L 1100 155 L 1200 160 L 1200 200 L 0 200 Z',
        'flatTerrain': 'M 0 160 L 1200 160 L 1200 200 L 0 200 Z',
        'bumpyFastTerrain': 'M 0 160 L 50 153 L 100 160 L 150 153 L 200 160 L 250 153 L 300 160 L 350 153 L 400 160 L 450 153 L 500 160 L 550 153 L 600 160 L 650 153 L 700 160 L 750 153 L 800 160 L 850 153 L 900 160 L 950 153 L 1000 160 L 1050 153 L 1100 160 L 1150 153 L 1200 160 L 1200 200 L 0 200 Z'
    };
    
    // Parse each terrain path
    for (const [sceneName, pathData] of Object.entries(terrainMap)) {
        terrainCoordinates[sceneName] = extractPathCoordinates(pathData);
    }
    
    console.log('✓ Terrain paths parsed:', terrainCoordinates);
}

function extractPathCoordinates(pathData) {
    // Parse SVG path data and extract M and L commands
    const points = [];
    const commands = pathData.match(/[ML]\s*[\d\s.,]+/g) || [];
    
    commands.forEach(cmd => {
        const parts = cmd.match(/[\d.]+/g) || [];
        if (parts.length >= 2) {
            const x = parseFloat(parts[0]);
            const y = parseFloat(parts[1]);
            points.push([x, y]);
        }
    });
    
    return points;
}

function getTerrainHeightAtX(terrainScene, x) {
    const points = terrainCoordinates[terrainScene];
    if (!points || points.length < 2) return 160; // Default flat terrain Y
    
    // Find the two points that x falls between
    for (let i = 0; i < points.length - 1; i++) {
        const x1 = points[i][0];
        const y1 = points[i][1];
        const x2 = points[i + 1][0];
        const y2 = points[i + 1][1];
        
        if (x >= x1 && x <= x2) {
            // Linear interpolation between the two points
            if (x1 === x2) return y1; // Vertical line
            const ratio = (x - x1) / (x2 - x1);
            return y1 + (y2 - y1) * ratio;
        }
    }
    
    // If x is beyond the path, return the last point's Y
    return points[points.length - 1][1];
}

// ===== EVENT LISTENERS =====
function setupEventListeners() {
    // Start button
    startBtn.addEventListener('click', startListening);
    
    // Stop button
    stopBtn.addEventListener('click', stopListening);
    
    // Reset button
    resetBtn.addEventListener('click', resetAll);
    
    // Speech recognition events
    recognition.onstart = onRecognitionStart;
    recognition.onresult = onRecognitionResult;
    recognition.onerror = onRecognitionError;
    recognition.onend = onRecognitionEnd;
}

// ===== SPEECH RECOGNITION HANDLERS =====
function startListening() {
    console.log('🎤 Starting speech recognition...');
    
    try {
        recognition.start();
        startBtn.disabled = true;
        stopBtn.disabled = false;
        startTime = Date.now();
        startTimer();
    } catch (error) {
        console.error('Error starting recognition:', error);
        showError('Could not access microphone. Please check permissions.');
    }
}

function stopListening() {
    console.log('⏹️ Stopping speech recognition...');
    isListening = false;
    recognition.stop();
    startBtn.disabled = false;
    stopBtn.disabled = true;
    stopTimer();
    pauseTerrainAnimation();
    updateStatus('stopped', 'Stopped Listening', '#6c757d');
}

function resetAll() {
    console.log('🔄 Resetting all stats...');
    fillerCount = 0;
    wordCount = 0;
    lastInterimText = '';
    smoothedSpeed = 0;
    currentSpeed = 0;
    startTime = null;
    stopTimer();
    pauseTerrainAnimation();
    transcriptEl.innerHTML = '<p class="placeholder">Your speech will appear here...</p>';
    
    // Reset animation
    document.getElementById('speedText').textContent = 'Speed: -- WPM';
    document.getElementById('animationInfo').textContent = 'Speak to see the ball respond to your pace';
    
    // Reset ball to default position
    const ball = document.getElementById('ball');
    ball.setAttribute('cy', '145');
    
    switchScene('flat');
    updateDisplay();
    updateStatus('ready', 'Ready to Start', '#6c757d');
}

function onRecognitionStart() {
    console.log('✅ Speech recognition started');
    isListening = true;
    resumeTerrainAnimation();
    updateStatus('listening', 'Listening...', '#00b09b');
}

function onRecognitionResult(event) {
    let newFinalTranscript = '';
    let currentInterimText = '';
    let foundFillerInThisResult = false;
    
    // Process NEW results only (starting from event.resultIndex)
    for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0].transcript.trim();
        const isFinal = result.isFinal;
        
        if (isFinal && transcript) {
            newFinalTranscript += transcript + ' ';
            
            // Check for filler words
            const hasFiller = checkForFillerWords(transcript);
            foundFillerInThisResult = foundFillerInThisResult || hasFiller;
            
            // Add to transcript display
            addToTranscript(transcript, hasFiller);
        } else if (!isFinal && transcript) {
            // Keep only the LATEST interim result
            currentInterimText = transcript;
        }
    }
    
    // Count ONLY genuinely new finalized words
    if (newFinalTranscript.trim()) {
        const newWords = newFinalTranscript.trim().split(/\s+/).filter(w => w.length > 1).length;
        wordCount += newWords;
        console.log(`✓ Added ${newWords} words. Total: ${wordCount}`);
    }
    
    // Update interim tracking
    lastInterimText = currentInterimText;
    
    // Update speed calculation in real-time
    updateSpeechSpeed();
}

function onRecognitionError(event) {
    console.error('Speech recognition error:', event.error);
    
    if (event.error === 'not-allowed') {
        showError('Microphone access denied. Please allow microphone permissions.');
    } else if (event.error === 'no-speech') {
        updateStatus('pause', 'No speech detected', '#9d50bb');
    } else {
        showError('Speech recognition error: ' + event.error);
    }
}

function onRecognitionEnd() {
    console.log('🔚 Speech recognition ended');
    if (isListening) {
        // Auto-restart if we're still supposed to be listening
        setTimeout(() => {
            if (isListening) {
                try {
                    recognition.start();
                } catch (error) {
                    console.error('Error restarting:', error);
                }
            }
        }, 100);
    }
}

// ===== IMPROVED FILLER WORD DETECTION =====
function checkForFillerWords(transcript) {
    const lowerTranscript = transcript.toLowerCase().trim();
    let foundFiller = false;
    
    // Clean the transcript for better matching
    const cleanTranscript = ' ' + lowerTranscript + ' ';
    
    fillerWords.forEach(word => {
        // Create search patterns
        const patterns = [
            ' ' + word + ' ',      // word with spaces around it
            ' ' + word + ',',      // word followed by comma
            ' ' + word + '.',      // word followed by period
            ' ' + word + '?',      // word followed by question mark
            ' ' + word + '!',      // word followed by exclamation
            '^' + word + ' ',      // word at beginning
            ' ' + word + '$'       // word at end
        ];
        
        // Check each pattern
        for (const pattern of patterns) {
            const regex = new RegExp(pattern, 'i');
            if (regex.test(cleanTranscript)) {
                fillerCount++;
                foundFiller = true;
                
                console.log(`✅ Detected filler word: "${word}" in: "${transcript}"`);
                
                // Visual feedback for filler word
                updateStatus('filler', `Filler detected: "${word}"`, '#ff9500');
                
                // Reset to listening after 1.5 seconds
                setTimeout(() => {
                    if (isListening) {
                        updateStatus('listening', 'Listening...', '#00b09b');
                    }
                }, 1500);
                
                break; // Found this filler word, move to next
            }
        }
    });
    
    // Update display with new count
    updateDisplay();
    
    return foundFiller;
}



// ===== SPEECH SPEED CALCULATION =====
function updateSpeechSpeed() {
    if (!startTime) return;
    
    const elapsedSeconds = (Date.now() - startTime) / 1000;
    const elapsedMinutes = elapsedSeconds / 60;
    
    // Only calculate after reasonable time has passed (1 second minimum)
    if (elapsedSeconds < 1) return;
    
    // Count finalized words + current interim result words
    const interimWords = lastInterimText.trim().split(/\s+/).filter(w => w.length > 1).length;
    const totalWords = wordCount + interimWords;
    
    // Calculate new speed
    const newSpeed = Math.round(totalWords / elapsedMinutes);
    
    // Apply smoothing to avoid wild jumps
    // Use weighted average: 70% old, 30% new
    if (smoothedSpeed === 0) {
        smoothedSpeed = newSpeed;
    } else {
        smoothedSpeed = Math.round(smoothedSpeed * 0.7 + newSpeed * 0.3);
    }
    
    currentSpeed = smoothedSpeed;
    updateSpeedVisualization();
}

function updateSpeedVisualization() {
    const speedText = document.getElementById('speedText');
    const animationInfo = document.getElementById('animationInfo');
    let newScene = 'flat';
    let infoText = 'Speak to see the ball respond to your pace';
    
    if (currentSpeed === 0) {
        // No speech yet - stationary on flat ground
        newScene = 'flat';
        infoText = 'Speak to see the ball respond to your pace';
        speedText.textContent = 'Speed: -- WPM';
        pauseTerrainAnimation();
    } else if (currentSpeed < 140) {
        // Slow speech - bumpy road with fewer bumps, slow scroll
        newScene = 'bumpySlowTerrain';
        infoText = `Slow pace: ${currentSpeed} WPM - Ball rolling over bumpy road`;
        speedText.textContent = `Speed: ${currentSpeed} WPM`;
        setAnimationDuration('bumpySlowTerrain', currentSpeed);
        resumeTerrainAnimation();
    } else if (currentSpeed <= 150) {
        // Steady speech - smooth rolling on flat ground
        newScene = 'flat';
        infoText = `Steady pace: ${currentSpeed} WPM - Ball rolling smoothly`;
        speedText.textContent = `Speed: ${currentSpeed} WPM`;
        pauseTerrainAnimation();
    } else {
        // Fast speech - bumpy road with more bumps, fast scroll
        newScene = 'bumpyFastTerrain';
        infoText = `Fast pace: ${currentSpeed} WPM - Ball rolling over rough terrain`;
        speedText.textContent = `Speed: ${currentSpeed} WPM`;
        setAnimationDuration('bumpyFastTerrain', currentSpeed);
        resumeTerrainAnimation();
    }
    
    // Update info text
    animationInfo.textContent = infoText;
    
    // Switch scene if needed
    if (newScene !== currentScene) {
        switchScene(newScene);
    }
}

function switchScene(newScene) {
    const terrains = document.querySelectorAll('.terrain');
    terrains.forEach(terrain => {
        terrain.style.display = 'none';
    });
    
    if (newScene === 'bumpySlowTerrain') {
        document.getElementById('bumpySlowTerrain').style.display = '';
    } else if (newScene === 'flat') {
        document.getElementById('flatTerrain').style.display = '';
    } else if (newScene === 'bumpyFastTerrain') {
        document.getElementById('bumpyFastTerrain').style.display = '';
    }
    
    currentScene = newScene;
    // Reset animation timer when switching scenes
    animationStartTime = Date.now();
}

function setAnimationDuration(terrainId, wpm) {
    const terrain = document.getElementById(terrainId);
    if (!terrain) return;
    
    const paths = terrain.querySelectorAll('.terrain-path');
    const ballGroup = document.getElementById('ballGroup');
    
    // Calculate duration based on WPM
    const baseDuration = 6;
    const baseWPM = 145;
    const duration = Math.max(1.5, baseDuration * (baseWPM / Math.max(wpm, 50)));
    
    // Store duration for reference
    currentAnimationDuration = duration;
    
    paths.forEach(path => {
        path.style.animationDuration = duration + 's';
    });
    
    // Match ball rotation speed to terrain speed
    ballGroup.style.animationDuration = duration + 's';
}

function pauseTerrainAnimation() {
    const terrains = document.querySelectorAll('.terrain-path');
    terrains.forEach(path => {
        path.style.animationPlayState = 'paused';
    });
    document.getElementById('ballGroup').style.animationPlayState = 'paused';
    
    // Cancel animation frame loop
    if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
    }
}

function resumeTerrainAnimation() {
    const terrains = document.querySelectorAll('.terrain-path');
    terrains.forEach(path => {
        path.style.animationPlayState = 'running';
    });
    document.getElementById('ballGroup').style.animationPlayState = 'running';
    
    // Start animation frame loop for ball position tracking
    if (!animationFrameId) {
        animationStartTime = Date.now();
        updateBallPositionLoop();
    }
}

function updateBallPositionLoop() {
    if (!animationStartTime) {
        animationFrameId = null;
        return;
    }
    
    const ball = document.getElementById('ball');
    const ballGroup = document.getElementById('ballGroup');
    const terrain = document.getElementById(currentScene);
    
    if (!ball || !ballGroup || !terrain || terrain.style.display === 'none') {
        animationFrameId = null;
        return;
    }
    
    // Calculate animation progress
    const elapsed = Date.now() - animationStartTime;
    const duration = currentAnimationDuration * 1000; // Convert to milliseconds
    const progress = (elapsed % duration) / duration; // 0 to 1, wraps at 100%
    
    // The terrain scrolls by 600px total, so calculate the scroll amount
    const scrollAmount = progress * 600; // 0 to 600 pixels
    
    // The ball's terrain X position = visual X + scroll amount
    // As terrain scrolls left (negative translate), the terrain shifts, so ball is over terrain_x = ballVisualX + scrollAmount
    const terrainX = ballVisualX + scrollAmount;
    
    // Get the Y height at this X position on the terrain
    const terrainY = getTerrainHeightAtX(currentScene, terrainX);
    
    // Update ball position
    ball.setAttribute('cy', terrainY.toFixed(1));
    
    // Update transform-origin to match ball center so rotation stays centered
    ballGroup.style.transformOrigin = `${ballVisualX}px ${terrainY.toFixed(1)}px`;
    
    // Continue loop
    animationFrameId = requestAnimationFrame(updateBallPositionLoop);
}

// ===== BALL POSITION TRACKING =====
// Removed - ball now stays fixed with only stripe rotation



function updateStatus(state, text, color) {
    // Remove all state classes
    statusLight.classList.remove('listening', 'filler', 'pause');
    
    // Add current state class
    if (state === 'listening') statusLight.classList.add('listening');
    if (state === 'filler') statusLight.classList.add('filler');
    if (state === 'pause') statusLight.classList.add('pause');
    
    // Update text
    statusText.textContent = text;
    statusDetail.textContent = getStatusDetail(state);
}

function getStatusDetail(state) {
    const details = {
        'ready': 'Click "Start Listening" to begin analysis',
        'listening': 'Speak naturally - we\'ll detect filler words',
        'filler': 'Try pausing instead of using filler words',
        'pause': 'Continue speaking or pause intentionally',
        'stopped': 'Analysis stopped. Click start to continue'
    };
    return details[state] || '';
}

function updateDisplay() {
    fillerCountEl.textContent = fillerCount;
    
    // Update duration
    if (startTime && isListening) {
        const seconds = Math.floor((Date.now() - startTime) / 1000);
        durationEl.textContent = seconds + 's';
    }
}

function addToTranscript(text, hadFiller) {
    const transcriptBox = transcriptEl;
    
    // Remove placeholder if present
    if (transcriptBox.querySelector('.placeholder')) {
        transcriptBox.innerHTML = '';
    }
    
    // Create new transcript entry
    const entry = document.createElement('div');
    entry.className = 'transcript-entry';
    
    const time = new Date().toLocaleTimeString([], { 
        hour12: false, 
        hour: '2-digit', 
        minute: '2-digit', 
        second: '2-digit' 
    });
    
    entry.innerHTML = `
        <span class="timestamp">[${time}]</span>
        <span class="text ${hadFiller ? 'filler-highlight' : ''}">"${text}"</span>
        ${hadFiller ? '<span class="filler-badge"><i class="fas fa-exclamation-circle"></i> Filler</span>' : ''}
    `;
    
    // Add to transcript (newest at top)
    transcriptBox.insertBefore(entry, transcriptBox.firstChild);
    
    // Limit to 10 entries
    const entries = transcriptBox.querySelectorAll('.transcript-entry');
    if (entries.length > 10) {
        entries[entries.length - 1].remove();
    }
    
    // Add CSS for highlighting if not present
    if (!document.querySelector('#fillerStyle')) {
        const style = document.createElement('style');
        style.id = 'fillerStyle';
        style.textContent = `
            .filler-highlight {
                background: linear-gradient(120deg, #ff950022 0%, #ff5e3a22 100%);
                padding: 2px 8px;
                border-radius: 4px;
                border-left: 3px solid #ff9500;
            }
            .transcript-entry {
                margin-bottom: 12px;
                padding: 8px 0;
                border-bottom: 1px solid #eee;
                display: flex;
                align-items: flex-start;
                gap: 10px;
            }
            .timestamp {
                color: #666;
                font-size: 0.9rem;
                font-family: monospace;
                min-width: 70px;
                flex-shrink: 0;
            }
            .text {
                flex-grow: 1;
            }
            .filler-badge {
                background: #ff9500;
                color: white;
                padding: 2px 8px;
                border-radius: 12px;
                font-size: 0.8rem;
                display: flex;
                align-items: center;
                gap: 4px;
                flex-shrink: 0;
            }
        `;
        document.head.appendChild(style);
    }
}

// ===== TIMER FUNCTIONS =====
function startTimer() {
    stopTimer();
    timerInterval = setInterval(() => {
        updateDisplay();
        // Continuously update speed during active listening for LIVE feedback
        if (isListening && startTime) {
            updateSpeechSpeed();
        }
    }, 500); // Update every 500ms for smooth real-time feedback
}

function stopTimer() {
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
}

// ===== TEST/DEMO FUNCTION =====
function checkForFillerWords(transcript) {
    const lowerTranscript = transcript.toLowerCase();
    let foundFiller = false;
    
    // Clean up the transcript for better matching
    const cleanTranscript = ' ' + lowerTranscript.replace(/[.,!?]/g, ' ') + ' ';
    
    // Check each filler word
    fillerWords.forEach(filler => {
        // Look for the filler word with word boundaries
        const pattern = new RegExp(`\\s${filler}\\s`, 'i');
        
        if (pattern.test(cleanTranscript)) {
            fillerCount++;
            foundFiller = true;
            
            console.log(`✅ Detected: "${filler}" in: "${transcript}"`);
            
            updateStatus('filler', `Filler: "${filler}"`, '#ff9500');
            
            setTimeout(() => {
                if (isListening) updateStatus('listening', 'Listening...', '#00b09b');
            }, 1500);
        }
    });
    
    updateDisplay();
    return foundFiller;
}

// ===== UTILITY FUNCTIONS =====
function showError(message) {
    console.error('❌ Error:', message);
    statusText.textContent = 'Error';
    statusDetail.textContent = message;
    statusLight.style.background = '#dc3545';
    
    // Show error for 5 seconds
    setTimeout(() => {
        if (!isListening) {
            updateStatus('ready', 'Ready to Start', '#6c757d');
        }
    }, 5000);
}

// ===== INITIALIZE ON LOAD =====
document.addEventListener('DOMContentLoaded', function() {
    init();
    setupDemoMode(); // Add demo button
});