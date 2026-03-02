console.log('Script.js is loading...');

let gameState = {
    currentLanguage: null,
    currentQuestion: null,
    currentQuestionIndex: 0,
    score: 0,
    timeRemaining: 30 * 60,
    timerInterval: null,
    questionQueue: [],
    wrongAttempts: 0,
    isRunning: false,
    sessionId: null,
    runAttemptsRemaining: 3,
    totalQuestionsAnswered: 0,
    totalRequired: 0
};

const JUDGE0_API = {
    baseURL: 'https://ce.judge0.com',
    timeout: 30000
};

const LANGUAGES = {
    python: { id: 71, name: 'Python', ext: '.py' },
    c: { id: 50, name: 'C', ext: '.c' },
    java: { id: 62, name: 'Java', ext: '.java' }
};


// ==================== COMMENT REMOVAL UTILITIES ====================

function removeComments(code, language) {
    if (!code || typeof code !== 'string') return '';
    
    if (language === 'python') {
        return removePythonComments(code);
    } else if (language === 'c' || language === 'java') {
        return removeCStyleComments(code);
    }
    
    return code;
}

function removePythonComments(code) {
    const lines = code.split('\n');
    return lines
        .map(line => {
            const hashIndex = line.indexOf('#');
            if (hashIndex === -1) return line;
            
            let inString = false;
            let stringChar = null;
            
            for (let i = 0; i < hashIndex; i++) {
                if ((line[i] === '"' || line[i] === "'") && line[i - 1] !== '\\') {
                    if (!inString) {
                        inString = true;
                        stringChar = line[i];
                    } else if (line[i] === stringChar) {
                        inString = false;
                    }
                }
            }
            
            if (!inString) {
                return line.substring(0, hashIndex).trimEnd();
            }
            return line;
        })
        .join('\n')
        .replace(/^\s*\n/gm, '\n')
        .trim();
}

function removeCStyleComments(code) {
    let result = '';
    let i = 0;
    
    while (i < code.length) {
        if (i < code.length - 1 && code[i] === '/' && code[i + 1] === '/') {
            while (i < code.length && code[i] !== '\n') {
                i++;
            }
            if (i < code.length) result += '\n';
            i++;
            continue;
        }
        
        if (i < code.length - 1 && code[i] === '/' && code[i + 1] === '*') {
            i += 2;
            while (i < code.length - 1 && !(code[i] === '*' && code[i + 1] === '/')) {
                if (code[i] === '\n') result += '\n';
                i++;
            }
            i += 2;
            continue;
        }
        
        if (code[i] === '"' || code[i] === "'") {
            const quote = code[i];
            result += code[i];
            i++;
            while (i < code.length) {
                result += code[i];
                if (code[i] === quote && code[i - 1] !== '\\') {
                    i++;
                    break;
                }
                i++;
            }
            continue;
        }
        
        result += code[i];
        i++;
    }
    
    return result
        .replace(/^\s*\n/gm, '\n')
        .trim();
}

// ==================== QUESTION DATABASE ====================

const QUESTIONS = {
    python: [
        { id: 1, title: 'Reverse a String', difficulty: 'easy',
          description: 'Find and fix the bug so the function correctly reverses a string.',
          code: `def reverse_string(s):
    rev = ""
    for i in range(len(s)):
        rev += s[i]
    return rev

print(reverse_string("hello"))`,
          testInput: '"hello"', expectedOutput: '"olleh"',
          explanation: 'Loop builds string in original order; should iterate from end to start.'
        },
        { id: 2, title: 'Find Maximum Number', difficulty: 'easy',
          description: 'Fix the function so it returns the largest number in the list.',
          code: `def find_max(arr):
    max_val = 0
    for n in arr:
        if n < max_val:
            max_val = n
    return max_val

print(find_max([4, 9, 2, 7]))`,
          testInput: '[4, 9, 2, 7]', expectedOutput: '9',
          explanation: 'Comparison is reversed; should update when n > max_val.'
        },
        { id: 3, title: 'Count Even Numbers', difficulty: 'easy',
          description: 'Correct the bug so it counts even numbers properly.',
          code: `def count_even(nums):
    count = 0
    for n in nums:
        if n % 2 == 1:
            count += 1
    return count

print(count_even([1,2,3,4,5]))`,
          testInput: '[1,2,3,4,5]', expectedOutput: '2',
          explanation: 'Condition checks odd numbers; should check n % 2 == 0.'
        },
        { id: 4, title: 'Remove Duplicates from List', difficulty: 'medium',
          description: 'Fix the logic so duplicates are removed.',
          code: `def remove_duplicates(arr):
    result = []
    for i in arr:
        if i in result:
            result.append(i)
    return result

print(remove_duplicates([1,2,2,3,1]))`,
          testInput: '[1,2,2,3,1]', expectedOutput: '[1, 2, 3]',
          explanation: 'Append occurs when item already in result; should append when not in result.'
        },
        { id: 5, title: 'Two Sum Problem', difficulty: 'medium',
          description: 'Return indices of two numbers whose sum equals target.',
          code: `def two_sum(nums, target):
    lookup = {}
    for i in range(len(nums)):
        diff = target - nums[i]
        if nums[i] in lookup:
            return [lookup[nums[i]], i]
        lookup[diff] = i

print(two_sum([2,7,11,15], 9))`,
          testInput: '[2,7,11,15], 9', expectedOutput: '[0, 1]',
          explanation: 'Lookup key should be the current number, not diff; algorithm swaps logic.'
        },
        { id: 6, title: 'Palindrome Checker', difficulty: 'medium',
          description: 'Fix the function to correctly check palindromes.',
          code: `def is_palindrome(s):
    return s == s.reverse()

print(is_palindrome("racecar"))`,
          testInput: '"racecar"', expectedOutput: 'True',
          explanation: 'Strings have no reverse method; use slicing s[::-1].'
        },
        { id: 7, title: 'Merge Two Sorted Arrays', difficulty: 'medium',
          description: 'Fix the merge logic.',
          code: `def merge(a, b):
    result = []
    i = j = 0

    while i < len(a) and j < len(b):
        if a[i] < b[j]:
            result.append(b[j])
            i += 1
        else:
            result.append(a[i])
            j += 1
    return result

print(merge([1,3,5],[2,4,6]))`,
          testInput: '[1,3,5],[2,4,6]', expectedOutput: '[1, 2, 3, 4, 5, 6]',
          explanation: 'Append logic uses wrong array in each branch and doesn\'t drain remaining elements.'
        },
        { id: 8, title: 'Frequency Counter', difficulty: 'medium',
          description: 'Fix the dictionary logic to count frequency correctly.',
          code: `def frequency(arr):
    freq = {}
    for i in arr:
        freq[i] += 1
    return freq

print(frequency([1,2,2,3,1]))`,
          testInput: '[1,2,2,3,1]', expectedOutput: '{1: 2, 2: 2, 3: 1}',
          explanation: 'Need to initialize missing keys to 0 before incrementing.'
        },
        { id: 9, title: 'Longest Substring Without Repeating Characters', difficulty: 'hard',
          description: 'Fix the sliding window logic.',
          code: `def longest_substring(s):
    seen = set()
    left = 0
    max_len = 0

    for right in range(len(s)):
        while s[right] in seen:
            seen.remove(s[right])
            left += 1
        seen.add(s[right])
        max_len = max(max_len, right - left)
    return max_len

print(longest_substring("abcabcbb"))`,
          testInput: '"abcabcbb"', expectedOutput: '3',
          explanation: 'Window length should be right - left + 1; removal of seen char and left increment is correct.'
        },
        { id: 10, title: 'Detect Cycle in Linked List', difficulty: 'hard',
          description: 'Fix Floyd’s Cycle Detection implementation.',
          code: `class Node:
    def __init__(self, val):
        self.val = val
        self.next = None

def has_cycle(head):
    slow = fast = head
    while fast and fast.next:
        slow = slow.next
        fast = fast.next
        if slow == fast:
            return True
    return False

# (create test list with cycle externally)`,
          testInput: '', expectedOutput: 'True (for cyclical list)',
          explanation: 'Fast pointer should advance two steps each iteration (fast = fast.next.next).'
        }
    ],
    c: [],
    java: []
};

// ==================== INITIALIZE QUESTIONS ====================

function initializeQuestionQueue(language) {
    gameState.questionQueue = [...QUESTIONS[language]];
    // Shuffle queue for variety
    shuffleArray(gameState.questionQueue);
}

function shuffleArray(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
}


// ==================== PAGE NAVIGATION ====================

function showPage(pageId) {
    // Hide all pages
    document.querySelectorAll('.page').forEach(page => {
        page.classList.add('hidden');
    });
    // Show selected page
    const page = document.getElementById(pageId);
    if (page) {
        page.classList.remove('hidden');
    }
}

function startGame() {
    console.log('startGame called');
    showPage('language-page');
}

function selectLanguage(language) {
    console.log('selectLanguage called with:', language);
    gameState.currentLanguage = language;
    gameState.score = 0;
    gameState.wrongAttempts = 0;
    gameState.timeRemaining = 30 * 60;
    gameState.isRunning = true;
    gameState.totalQuestionsAnswered = 0;

    // Initialize session on backend
    fetch('/session/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: LANGUAGES[language].name })
    })
    .then(r => r.json())
    .then(data => {
        if (data.error) throw new Error(data.error);
        gameState.sessionId = data.sessionId;
        gameState.currentQuestion = data.question;
        gameState.runAttemptsRemaining = data.question.runAttemptsRemaining || 3;
        gameState.totalRequired = data.progress ? data.progress.total : 5;

        // Update language tag display
        const langTag = document.getElementById('language-tag');
        if (langTag) langTag.textContent = LANGUAGES[language].name;

        displayQuestion();
        showPage('competition-page');
        startTimer();
    })
    .catch(err => {
        console.error('Failed to initialize session:', err);
        alert('Failed to start session. See console for details.');
    });
}

function loadNextQuestion() {
    // Fetch next question from backend
    if (!gameState.sessionId) {
        console.error('No sessionId when loading next question');
        endGame();
        return;
    }

    fetch(`/session/${gameState.sessionId}/question`)
        .then(r => r.json())
        .then(data => {
            if (data.completed) {
                endGame();
                return;
            }
            gameState.currentQuestion = data.question;
            gameState.runAttemptsRemaining = data.question.runAttemptsRemaining || 3;
            // update totalRequired if server adjusted due to a penalty
            if (typeof data.progress !== 'undefined') {
                gameState.totalRequired = data.progress.total;
            }
            displayQuestion();
        })
        .catch(err => {
            console.error('Failed to load next question:', err);
            endGame();
        });
}

function displayQuestion() {
    const question = gameState.currentQuestion;
    if (!question) {
        console.error('No question to display');
        endGame();
        return;
    }
    
    const panel = document.querySelector('.panel-content');
    if (!panel) {
        console.error('Panel content not found');
        return;
    }
    
    // Update content (do not render expected output)
    panel.innerHTML = `
        <div class="problem-section">
            <h5>📋 PROBLEM</h5>
            <p>${question.description}</p>
        </div>
        
        <div class="code-section">
            <h5>🐛 BUGGY CODE</h5>
            <pre class="code-display">${escapeHtml(question.buggyCode || question.code || '')}</pre>
        </div>
        
        <div class="test-input-section">
            <h5>📥 TEST INPUT</h5>
            <pre class="test-input-display">${escapeHtml(question.testInput || '(no input)')}</pre>
        </div>
    `;
    
    // Update header
    const headerEl = document.querySelector('.panel-header');
    if (headerEl) {
        headerEl.innerHTML = `
            <div>
                <h3>${question.title}</h3>
            </div>
            <span class="difficulty-tag ${question.difficulty.toLowerCase()}">${question.difficulty.toUpperCase()}</span>
        `;
    }
    
    // Clear editor and output
    const codeInput = document.querySelector('.code-input');
    if (codeInput) {
        codeInput.value = question.buggyCode || question.code || '';
        // reset run button state
        const runBtn = document.getElementById('run-btn');
        if (runBtn) {
            runBtn.disabled = false;
            runBtn.textContent = '▶ RUN';
        }
    }
    
    const outputEl = document.querySelector('.output-text');
    if (outputEl) {
        outputEl.textContent = '';
    }
    
    const resultMsg = document.getElementById('result-message');
    if (resultMsg) {
        resultMsg.innerHTML = '';
        resultMsg.style.display = 'none';
    }
    
    // Update progress
    updateProgressDisplay();
}

// ==================== TIMER ====================

function startTimer() {
    if (gameState.timerInterval) clearInterval(gameState.timerInterval);
    
    gameState.timerInterval = setInterval(() => {
        gameState.timeRemaining--;
        updateTimerDisplay();
        
        if (gameState.timeRemaining <= 0) {
            clearInterval(gameState.timerInterval);
            endGame();
        }
    }, 1000);
}

function updateTimerDisplay() {
    const minutes = Math.floor(gameState.timeRemaining / 60);
    const seconds = gameState.timeRemaining % 60;
    const timerEl = document.querySelector('.timer-display');
    if (timerEl) {
        timerEl.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
        
        // Change color when time is low
        if (gameState.timeRemaining <= 300) {
            timerEl.classList.add('low-time');
        }
    }
}

// ==================== JUDGE0 API INTEGRATION ====================

async function submitCodeToJudge0(languageId, code, stdin = '') {
    try {
        const languageMap = { 71: 'python', 50: 'c', 62: 'java' };
        const language = languageMap[languageId];
        const cleanCode = removeComments(code, language);
        
        const payload = {
            language_id: languageId,
            source_code: cleanCode,
            stdin: stdin
        };
        
        const response = await fetch(`${JUDGE0_API.baseURL}/submissions?base64_encoded=false`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });
        
        if (!response.ok) {
            throw new Error(`Judge0 API error: ${response.status}`);
        }
        
        const data = await response.json();
        return data.token;
    } catch (error) {
        console.error('Error submitting to Judge0:', error);
        throw error;
    }
}

async function getExecutionResult(token) {
    try {
        const response = await fetch(`${JUDGE0_API.baseURL}/submissions/${token}?base64_encoded=false`);
        
        if (!response.ok) {
            throw new Error(`Judge0 API error: ${response.status}`);
        }
        
        const data = await response.json();
        
        // Status codes:
        // 1 = In Queue, 2 = Processing, 3 = Accepted, 4 = Wrong Answer
        // 5 = Time Limit Exceeded, 6 = Compilation Error, 7 = Runtime Error
        if (data.status.id <= 2) {
            // Still processing
            return null;
        }
        
        return {
            statusId: data.status.id,
            status: data.status.description,
            stdout: data.stdout || '',
            stderr: data.stderr || '',
            compileOutput: data.compile_output || ''
        };
    } catch (error) {
        console.error('Error fetching result from Judge0:', error);
        throw error;
    }
}

async function runCode() {
    const code = document.querySelector('.code-input').value;
    if (!code.trim()) {
        showOutput('Error: Code is empty', 'error');
        return;
    }

    if (!gameState.sessionId || !gameState.currentQuestion) {
        showOutput('No active session or question', 'error');
        return;
    }

    try {
        showOutput('Running (this consumes one run attempt)...', 'warning');

        const resp = await fetch(`/session/${gameState.sessionId}/run`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code, questionId: gameState.currentQuestion.id })
        });

        const data = await resp.json();

        if (!data) {
            showOutput('No response from server', 'error');
            return;
        }

        if (data.success === false && data.message) {
            showOutput(data.message, 'error');
        }

        if (typeof data.output !== 'undefined') {
            showOutput(data.output || data.errors || '', data.success ? 'success' : 'error');
        }

        // Update run attempts remaining
        if (typeof data.attemptsRemaining !== 'undefined') {
            gameState.runAttemptsRemaining = data.attemptsRemaining;
        }

        if (gameState.runAttemptsRemaining <= 0) {
            const runBtn = document.getElementById('run-btn');
            if (runBtn) {
                runBtn.disabled = true;
            }
            showFeedback('Maximum run attempts reached. Please submit your answer.', 'error');
        }
    } catch (error) {
        showOutput(`Error: ${error.message}`, 'error');
    }
}

function showOutput(text, status = 'info') {
    const outputEl = document.querySelector('.output-text');
    outputEl.textContent = text;
    
    const statusEl = document.querySelector('.output-status');
    statusEl.textContent = `[${status.toUpperCase()}]`;
    statusEl.className = `output-status ${status}`;
}

// ==================== CODE SUBMISSION ====================

async function submitCode() {
    const code = document.querySelector('.code-input').value;
    if (!code.trim()) {
        showFeedback('Code is empty!', 'error');
        return;
    }

    if (!gameState.sessionId || !gameState.currentQuestion) {
        showFeedback('No active session or question', 'error');
        return;
    }

    try {
        showFeedback('Submitting...', 'warning');

        const resp = await fetch(`/session/${gameState.sessionId}/submit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code, questionId: gameState.currentQuestion.id })
        });

        const data = await resp.json();

        if (data.error) {
            showFeedback(data.error, 'error');
            return;
        }

        // Show output or errors
        if (data.output) {
            showOutput(data.output, data.isCorrect ? 'success' : 'error');
        }

        // update attempted count regardless of correctness
        gameState.totalQuestionsAnswered = data.questionsAttempted || gameState.totalQuestionsAnswered + 1;
        if (data.isCorrect) {
            showFeedback('✓ CORRECT! Output matches expected result.', 'success');
            gameState.score = data.score || gameState.score;
            // if totalRequired returned, update it as well (penalty cases)
            if (typeof data.totalRequired !== 'undefined') {
                gameState.totalRequired = data.totalRequired;
            }
            updateScoreDisplay();
        } else {
            gameState.wrongAttempts++;
            showFeedback('✗ WRONG! A penalty question has been added.', 'error');
        }

        // If test complete, show results; otherwise load next question
        if (data.testComplete) {
            endGame();
        } else {
            // Load next question from backend (reset run attempts will be handled by backend)
            setTimeout(() => {
                loadNextQuestion();
            }, 1200);
        }
    } catch (error) {
        showFeedback(`Error: ${error.message}`, 'error');
    }
}

function handleWrongAttempt() {
    if (gameState.wrongAttempts === 1) {
        // Change to medium difficulty
        changeDifficulty('medium');
        showFeedback('⚠ 1 Wrong: Question difficulty increased to MEDIUM', 'warning');
    } else if (gameState.wrongAttempts === 3) {
        // Change to hard difficulty
        changeDifficulty('hard');
        showFeedback('⚠ 3 Wrongs: Question difficulty increased to HARD', 'warning');
    } else if (gameState.wrongAttempts === 5) {
        // Change to very hard difficulty
        changeDifficulty('veryHard');
        showFeedback('⚠ 5 Wrongs: Question difficulty set to VERY HARD', 'warning');
    }
}

function changeDifficulty(difficulty) {
    const tag = document.querySelector('.difficulty-tag');
    tag.className = `difficulty-tag ${difficulty.toLowerCase()}`;
    tag.textContent = difficulty.toUpperCase();
}

function calculatePoints(difficulty) {
    switch (difficulty.toLowerCase()) {
        case 'medium': return 100;
        case 'hard': return 150;
        case 'veryhard': return 200;
        default: return 50;
    }
}

function compareOutput(actual, expected) {
    // Normalize both outputs: trim and split by lines
    const actualLines = actual.split('\n').map(line => line.trim()).filter(line => line);
    const expectedLines = expected.split('\n').map(line => line.trim()).filter(line => line);
    
    if (actualLines.length !== expectedLines.length) return false;
    
    for (let i = 0; i < actualLines.length; i++) {
        if (actualLines[i] !== expectedLines[i]) return false;
    }
    
    return true;
}

function showFeedback(message, type) {
    const feedbackEl = document.getElementById('result-message');
    feedbackEl.innerHTML = message.replace(/\n/g, '<br>');
    feedbackEl.className = `result-feedback ${type}`;
    feedbackEl.style.display = 'block';
}

function skipQuestion() {
    const question = gameState.currentQuestion;
    showFeedback(`Skipped: ${question.title} - Queue updated`, 'warning');
    gameState.totalQuestionsAnswered++;
    
    // Re-queue the question
    gameState.questionQueue.push(question);
    
    setTimeout(() => {
        loadNextQuestion();
    }, 1500);
}

// ==================== RESULTS PAGE ====================

function endGame() {
    clearInterval(gameState.timerInterval);
    gameState.isRunning = false;

    // fetch final statistics from backend (handles early termination)
    if (gameState.sessionId) {
        fetch(`/session/${gameState.sessionId}/stats`)
            .then(r => r.json())
            .then(stats => {
                document.querySelector('.results-title').textContent = 'GAME OVER';
                document.getElementById('final-score').textContent = stats.score || 0;
                document.getElementById('questions-attempted').textContent = stats.questionsAttempted || 0;
                // solved = score/5
                const solved = stats.score ? Math.floor(stats.score / 5) : 0;
                document.getElementById('questions-solved').textContent = solved;
                document.getElementById('wrong-count').textContent = stats.wrongCount || 0;
                document.getElementById('time-spent').textContent = stats.timespentFormatted || '0:00';

                const message = document.querySelector('.result-message');
                // simple survived logic same as before
                const survived = stats.score >= 400;
                if (survived) {
                    message.textContent = '🟢 YOU SURVIVED! Great job!';
                    message.className = 'result-message survived';
                } else {
                    message.textContent = '🔴 ELIMINATED! Try again?';
                    message.className = 'result-message eliminated';
                }
                showPage('results-page');
            })
            .catch(err => {
                console.error('Failed to fetch stats on endGame', err);
                // fallback to local values
                document.querySelector('.results-title').textContent = 'GAME OVER';
                document.getElementById('final-score').textContent = gameState.score;
                document.getElementById('questions-attempted').textContent = gameState.totalQuestionsAnswered;
                document.getElementById('questions-solved').textContent = Math.floor(gameState.score / 5);
                document.getElementById('wrong-count').textContent = gameState.wrongAttempts;
                document.getElementById('time-spent').textContent = formatTime( (30*60) - gameState.timeRemaining );
                showPage('results-page');
            });
    } else {
        // no session; just show local state
        document.querySelector('.results-title').textContent = 'GAME OVER';
        document.getElementById('final-score').textContent = gameState.score;
        document.getElementById('questions-attempted').textContent = gameState.totalQuestionsAnswered;
        document.getElementById('questions-solved').textContent = Math.floor(gameState.score / 5);
        document.getElementById('wrong-count').textContent = gameState.wrongAttempts;
        document.getElementById('time-spent').textContent = formatTime( (30*60) - gameState.timeRemaining );
        showPage('results-page');
    }
}

function updateScoreDisplay() {
    const scoreEl = document.querySelector('.score-value');
    if (scoreEl) {
        scoreEl.textContent = gameState.score;
    }
}

function updateProgressDisplay() {
    const progressEl = document.querySelector('.progress-pill');
    const textEl = document.getElementById('progress-text');
    const text = `Question ${gameState.totalQuestionsAnswered + 1} / ${gameState.totalRequired}`;
    if (progressEl) {
        progressEl.textContent = text;
    }
    if (textEl) {
        textEl.textContent = text;
    }
}

// ==================== UTILITY FUNCTIONS ====================

function escapeHtml(text) {
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };
    return text.replace(/[&<>"']/g, m => map[m]);
}

// ==================== EVENT LISTENERS ====================

document.addEventListener('DOMContentLoaded', () => {
    console.log('Script loaded and DOM ready');
    
    // Start page button
    const startBtn = document.getElementById('start-btn');
    if (startBtn) {
        console.log('Start button found, attaching click handler');
        startBtn.addEventListener('click', startGame);
    } else {
        console.error('Start button not found');
    }
    
    // Language selection buttons
    const pythonBtn = document.getElementById('python-btn');
    const cBtn = document.getElementById('c-btn');
    const javaBtn = document.getElementById('java-btn');
    
    if (pythonBtn) pythonBtn.addEventListener('click', () => selectLanguage('python'));
    if (cBtn) cBtn.addEventListener('click', () => selectLanguage('c'));
    if (javaBtn) javaBtn.addEventListener('click', () => selectLanguage('java'));
    
    // Code submission buttons
    const runBtn = document.getElementById('run-btn');
    const submitBtn = document.getElementById('submit-btn');
    const skipBtn = document.getElementById('skip-btn');
    
    if (runBtn) runBtn.addEventListener('click', runCode);
    if (submitBtn) submitBtn.addEventListener('click', submitCode);
    if (skipBtn) skipBtn.addEventListener('click', skipQuestion);
    
    // Results page button
    const restartBtn = document.getElementById('restart-btn');
    if (restartBtn) {
        restartBtn.addEventListener('click', () => {
            gameState = {
                currentLanguage: null,
                currentQuestion: null,
                currentQuestionIndex: 0,
                score: 0,
                timeRemaining: 30 * 60,
                timerInterval: null,
                questionQueue: [],
                wrongAttempts: 0,
                isRunning: false,
                totalQuestionsAnswered: 0,
                totalRequired: 0,
                sessionId: null,
                runAttemptsRemaining: 3
            };
            showPage('start-page');
        });
    }
    
    // Initialize with start page
    console.log('Initializing pages...');
    showPage('start-page');
    updateTimerDisplay();
    console.log('Initialization complete');

    // Disable paste in code editor and show alert
    const codeInput = document.getElementById('user-code') || document.querySelector('.code-input');
    if (codeInput) {
        codeInput.addEventListener('paste', (e) => {
            e.preventDefault();
            alert('Pasting is disabled in this editor.');
            return false;
        });

        codeInput.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V')) {
                e.preventDefault();
                alert('Pasting is disabled in this editor.');
                return false;
            }
        });
    }

    // Disable right-click context menu on entire page
    document.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        alert('Right click is disabled during the test.');
        return false;
    });
});

