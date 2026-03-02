const express = require('express');
const { execSync, spawnSync } = require('child_process');
const bodyParser = require('body-parser');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const os = require('os');

const app = express();
app.use(bodyParser.json({ limit: '50mb' }));
app.use(cors());

// Serve static files (HTML, CSS, JS)
app.use(express.static(path.join(__dirname)));

// ==================== IN-MEMORY STORAGE ====================
// sessionId -> session data
// session structure will include dynamic totals, used questions, wrong/penalty counts, etc.
const sessions = new Map();
// sessionId -> queue of question ids currently pending
const questionQueues = new Map();

// ==================== QUESTION DATA (IN-MEMORY) ====================

const pythonQuestions = [
    // EASY LEVEL
    {
        id: 'py1',
        title: 'Reverse a String',
        description: 'Find and fix the bug so the function correctly reverses a string.',
        buggyCode: `def reverse_string(s):
    rev = ""
    for i in range(len(s)):
        rev += s[i]
    return rev

print(reverse_string("hello"))`,
        expectedOutput: 'olleh',
        difficulty: 'easy',
        explanation: 'Loop builds string in original order; should iterate from end to start.'
    },
    {
        id: 'py2',
        title: 'Find Maximum Number',
        description: 'Fix the function so it returns the largest number in the list.',
        buggyCode: `def find_max(arr):
    max_val = 0
    for n in arr:
        if n < max_val:
            max_val = n
    return max_val

print(find_max([4, 9, 2, 7]))`,
        expectedOutput: '9',
        difficulty: 'easy',
        explanation: 'Comparison is reversed; should update when n > max_val.'
    },
    {
        id: 'py3',
        title: 'Count Even Numbers',
        description: 'Correct the bug so it counts even numbers properly.',
        buggyCode: `def count_even(nums):
    count = 0
    for n in nums:
        if n % 2 == 1:
            count += 1
    return count

print(count_even([1,2,3,4,5]))`,
        expectedOutput: '2',
        difficulty: 'easy',
        explanation: 'Condition checks odd numbers; should check n % 2 == 0.'
    },
    // MEDIUM LEVEL
    {
        id: 'py4',
        title: 'Remove Duplicates from List',
        description: 'Fix the logic so duplicates are removed.',
        buggyCode: `def remove_duplicates(arr):
    result = []
    for i in arr:
        if i in result:
            result.append(i)
    return result

print(remove_duplicates([1,2,2,3,1]))`,
        expectedOutput: '[1, 2, 3]',
        difficulty: 'medium',
        explanation: 'Append occurs when item already in result; should append when not in result.'
    },
    {
        id: 'py5',
        title: 'Two Sum Problem',
        description: 'Return indices of two numbers whose sum equals target.',
        buggyCode: `def two_sum(nums, target):
    lookup = {}
    for i in range(len(nums)):
        diff = target - nums[i]
        if nums[i] in lookup:
            return [lookup[nums[i]], i]
        lookup[diff] = i

print(two_sum([2,7,11,15], 9))`,
        expectedOutput: '[0, 1]',
        difficulty: 'medium',
        explanation: 'Lookup key should be the current number, not diff; algorithm swaps logic.'
    },
    {
        id: 'py6',
        title: 'Palindrome Checker',
        description: 'Fix the function to correctly check palindromes.',
        buggyCode: `def is_palindrome(s):
    return s == s.reverse()

print(is_palindrome("racecar"))`,
        expectedOutput: 'True',
        difficulty: 'medium',
        explanation: 'Strings have no reverse method; use slicing s[::-1].'
    },
    {
        id: 'py7',
        title: 'Merge Two Sorted Arrays',
        description: 'Fix the merge logic.',
        buggyCode: `def merge(a, b):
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
        expectedOutput: '[1, 2, 3, 4, 5, 6]',
        difficulty: 'medium',
        explanation: 'Append logic uses wrong array in each branch and doesn\'t drain remaining elements.'
    },
    {
        id: 'py8',
        title: 'Frequency Counter',
        description: 'Fix the dictionary logic to count frequency correctly.',
        buggyCode: `def frequency(arr):
    freq = {}
    for i in arr:
        freq[i] += 1
    return freq

print(frequency([1,2,2,3,1]))`,
        expectedOutput: '{1: 2, 2: 2, 3: 1}',
        difficulty: 'medium',
        explanation: 'Need to initialize missing keys to 0 before incrementing.'
    },
    // HARD LEVEL
    {
        id: 'py9',
        title: 'Longest Substring Without Repeating Characters',
        description: 'Fix the sliding window logic.',
        buggyCode: `def longest_substring(s):
    seen = set()
    left = 0
    max_len = 0

    for right in range(len(s)):
        while s[right] in seen:
            seen.remove(s[right]);
            left += 1
        seen.add(s[right])
        max_len = max(max_len, right - left)
    return max_len

print(longest_substring("abcabcbb"))`,
        expectedOutput: '3',
        difficulty: 'hard',
        explanation: 'Window length should be right - left + 1; removal of seen char and left increment is correct.'
    },
    {
        id: 'py10',
        title: 'Detect Cycle in Linked List',
        description: 'Fix Floyd’s Cycle Detection implementation.',
        buggyCode: `class Node:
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
        expectedOutput: 'True (for cyclical list)',
        difficulty: 'hard',
        explanation: 'Fast pointer should advance two steps each iteration (fast = fast.next.next).'
    }
];

const cQuestions = [];

const javaQuestions = [];

const allQuestions = {
    'Python': pythonQuestions,
    'C': cQuestions,
    'Java': javaQuestions
};

// ==================== CONFIGURATION & HELPER FUNCTIONS ====================

// base number of questions required to win (without penalties)
const BASE_QUESTIONS = 5;
// desired difficulty distribution for the base questions
const DIFFICULTY_DISTRIBUTION = {
    easy: 2,
    medium: 2,
    hard: 1
};

/**
 * Pick a set of question ids for the initial queue respecting the difficulty distribution.
 * Falls back gracefully if the pool doesn't have enough items of a given difficulty.
 */
function selectBalancedQuestions(language) {
    const all = allQuestions[language];
    const selected = [];

    // helper to grab n random items of a given difficulty that aren't already selected
    function pick(difficulty, count) {
        const candidates = all.filter(q => q.difficulty === difficulty && !selected.includes(q.id));
        shuffleArray(candidates);
        for (let i = 0; i < count && i < candidates.length; i++) {
            selected.push(candidates[i].id);
        }
    }

    // shuffle utility
    function shuffleArray(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
    }

    // pick according to distribution
    Object.entries(DIFFICULTY_DISTRIBUTION).forEach(([diff, cnt]) => {
        pick(diff, cnt);
    });

    // if we didn't reach BASE_QUESTIONS (because some difficulties lacked enough items), fill from remaining pool
    if (selected.length < BASE_QUESTIONS) {
        const remaining = all.filter(q => !selected.includes(q.id));
        shuffleArray(remaining);
        for (let i = selected.length; i < BASE_QUESTIONS && i - selected.length < remaining.length; i++) {
            selected.push(remaining[i - selected.length].id);
        }
    }

    // ensure we never exceed the number of available questions
    return selected.slice(0, Math.min(selected.length, all.length));
}

/**
 * Utility to get list of unused question ids for a session
 */
function getUnusedQuestionIds(session) {
    const all = allQuestions[session.language];
    return all
        .map(q => q.id)
        .filter(id => !session.usedQuestions.includes(id));
}

// ====================

/**
 * Initialize a new session with a shuffled question queue
 */
function initializeSession(language, sessionId) {
    // pick initial base queue according to difficulty distribution
    const baseIds = selectBalancedQuestions(language);

    // track used questions to avoid repeats (includes base and later penalties)
    sessions.set(sessionId, {
        language,
        score: 0,
        questionsAttempted: 0,
        questionsSolved: 0,
        startTime: Date.now(),
        endTime: null,
        usedQuestions: [...baseIds],
        wrongCount: 0,
        penaltyCount: 0,
        totalRequired: BASE_QUESTIONS, // will increment with penalties
        runCounts: {} // filled below
    });

    questionQueues.set(sessionId, {
        currentQueue: [...baseIds]
    });

    // initialize per-question run counts (max 3 tries per question)
    const session = sessions.get(sessionId);
    baseIds.forEach(id => {
        session.runCounts[id] = 0;
    });

    // return the first question object to the caller
    return getQuestion(baseIds[0], language);
}

/**
 * Get question by ID
 */
function getQuestion(questionId, language) {
    return allQuestions[language].find(q => q.id === questionId);
}

/**
 * Get next question from current queue
 */
function getNextQuestion(sessionId) {
    const queue = questionQueues.get(sessionId);
    if (!queue || queue.currentQueue.length === 0) {
        return null;
    }
    const questionId = queue.currentQueue[0];
    const session = sessions.get(sessionId);
    return getQuestion(questionId, session.language);
}

/**
 * Handle submission: update queue and score
 */
function handleSubmission(sessionId, questionId, isCorrect) {
    const queue = questionQueues.get(sessionId);
    const session = sessions.get(sessionId);

    // always remove the current question from queue (whether correct or wrong)
    queue.currentQueue.shift();
    session.questionsAttempted++;

    // mark question as used (should already be but safe)
    if (!session.usedQuestions.includes(questionId)) {
        session.usedQuestions.push(questionId);
    }

    if (isCorrect) {
        session.score += 5;
        session.questionsSolved++;
    } else {
        // wrong answer: increment counter
        session.wrongCount = (session.wrongCount || 0) + 1;
        // attempt to add a penalty question
        const unusedIds = getUnusedQuestionIds(session);
        if (unusedIds.length > 0) {
            const randId = unusedIds[Math.floor(Math.random() * unusedIds.length)];
            queue.currentQueue.push(randId);
            session.usedQuestions.push(randId);
            // ensure run count exists
            session.runCounts[randId] = 0;

            // only count penalty if a question was actually added
            session.penaltyCount = (session.penaltyCount || 0) + 1;
            session.totalRequired = BASE_QUESTIONS + session.penaltyCount;
        }
    }

    // Check if test is complete
    const isComplete = queue.currentQueue.length === 0;
    if (isComplete) {
        session.endTime = Date.now();
    }

    // Reset run count for the next question (if any)
    const nextQuestionId = queue.currentQueue[0];
    if (nextQuestionId && session.runCounts) {
        session.runCounts[nextQuestionId] = 0;
    }

    return { session, isComplete };
}

/**
 * Execute code using child_process (with proper multi-language support)
 * Handles Python, C, and Java with proper error handling and timeouts
 */
function executeCode(code, language) {
    const tempDir = path.join(__dirname, 'temp');
    if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
    }

    const timestamp = Date.now();
    let sourceFile, outputFile, compileCommand, runCommand, isExecutable = false;
    const filesToClean = [];

    try {
        switch (language.toLowerCase()) {
            case 'python':
                // ========== PYTHON EXECUTION ==========
                sourceFile = path.join(tempDir, `script_${timestamp}.py`);
                fs.writeFileSync(sourceFile, code, 'utf-8');
                filesToClean.push(sourceFile);

                // Run directly with python
                runCommand = ['python', sourceFile];
                break;

            case 'c':
                // ========== C EXECUTION ==========
                sourceFile = path.join(tempDir, `program_${timestamp}.c`);
                // Platform-specific executable name
                outputFile = path.join(
                    tempDir, 
                    os.platform() === 'win32' 
                        ? `program_${timestamp}.exe` 
                        : `program_${timestamp}`
                );
                
                fs.writeFileSync(sourceFile, code, 'utf-8');
                filesToClean.push(sourceFile, outputFile);

                // Compile C code
                const compileResult = spawnSync('gcc', [sourceFile, '-o', outputFile], {
                    timeout: 5000,
                    encoding: 'utf-8',
                    maxBuffer: 10 * 1024 * 1024
                });

                if (compileResult.error || compileResult.status !== 0) {
                    return {
                        success: false,
                        output: '',
                        error: compileResult.stderr || compileResult.error?.message || 'Compilation failed',
                        compileError: true
                    };
                }

                // Run compiled executable
                runCommand = [outputFile];
                isExecutable = true;
                break;

            case 'java':
                // ========== JAVA EXECUTION ==========
                // Use fixed name "Main.java" - Java requires class name to match filename
                sourceFile = path.join(tempDir, `Main.java`);
                const classFile = path.join(tempDir, 'Main.class');
                
                fs.writeFileSync(sourceFile, code, 'utf-8');
                filesToClean.push(sourceFile, classFile);

                // Compile Java code - compile in the temp directory so .class is created there
                const javaCompileResult = spawnSync('javac', [sourceFile], {
                    timeout: 5000,
                    cwd: tempDir,
                    encoding: 'utf-8',
                    maxBuffer: 10 * 1024 * 1024
                });

                if (javaCompileResult.error || javaCompileResult.status !== 0) {
                    return {
                        success: false,
                        output: '',
                        error: javaCompileResult.stderr || javaCompileResult.error?.message || 'Compilation failed',
                        compileError: true
                    };
                }

                // Run Java class - specify classpath and class name (without .class)
                runCommand = ['java', '-cp', tempDir, 'Main'];
                isExecutable = true;
                break;

            default:
                return {
                    success: false,
                    output: '',
                    error: `Unsupported language: ${language}`
                };
        }

        // ========== EXECUTE THE CODE ==========
        const result = spawnSync(runCommand[0], runCommand.slice(1), {
            timeout: 5000,
            encoding: 'utf-8',
            maxBuffer: 10 * 1024 * 1024,
            stdio: ['pipe', 'pipe', 'pipe']
        });

        if (result.error) {
            // Timeout or spawn error
            if (result.error.code === 'ETIMEDOUT') {
                return {
                    success: false,
                    output: result.stdout || '',
                    error: 'Execution timeout (5 seconds limit). Possible infinite loop.'
                };
            }
            return {
                success: false,
                output: result.stdout || '',
                error: result.error.message || 'Execution failed'
            };
        }

        // Check exit code
        if (result.status !== 0 && result.status !== null) {
            return {
                success: false,
                output: result.stdout || '',
                error: result.stderr || `Program exited with code ${result.status}`
            };
        }

        return {
            success: true,
            output: result.stdout || '',
            error: result.stderr || '',
            compileError: false
        };

    } catch (error) {
        return {
            success: false,
            output: '',
            error: error.message || 'Unknown error during execution'
        };
    } finally {
        // ========== CLEANUP TEMP FILES ==========
        filesToClean.forEach(file => {
            try {
                if (fs.existsSync(file)) {
                    fs.unlinkSync(file);
                }
            } catch (e) {
                // Silently ignore cleanup errors
            }
        });
    }
}

// ==================== API ROUTES ====================

/**
 * GET /questions/:language
 * Get all questions for a language
 */
app.get('/questions/:language', (req, res) => {
    const { language } = req.params;
    const questions = allQuestions[language];

    if (!questions) {
        return res.status(404).json({ error: 'Language not found' });
    }

    // Return without expectedOutput for security
    const publicQuestions = questions.map(q => ({
        id: q.id,
        title: q.title,
        description: q.description,
        buggyCode: q.buggyCode,
        difficulty: q.difficulty
    }));

    res.json(publicQuestions);
});

/**
 * POST /session/init
 * Initialize a new session
 */
app.post('/session/init', (req, res) => {
    const { language } = req.body;

    if (!allQuestions[language]) {
        return res.status(400).json({ error: 'Invalid language' });
    }

    // ensure there are questions available for chosen language
    if (!allQuestions[language] || allQuestions[language].length === 0) {
        return res.status(400).json({ error: 'No questions available for this language' });
    }

    const sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const firstQuestion = initializeSession(language, sessionId);
    if (!firstQuestion) {
        // should not happen if pool non-empty, but guard
        return res.status(500).json({ error: 'Failed to initialize question' });
    }
    const session = sessions.get(sessionId);
    const usedRuns = (session && session.runCounts && typeof session.runCounts[firstQuestion.id] !== 'undefined') ? session.runCounts[firstQuestion.id] : 0;
    const runAttemptsRemaining = Math.max(0, 3 - usedRuns);

    res.json({
        sessionId,
        language,
        question: {
            id: firstQuestion.id,
            title: firstQuestion.title,
            description: firstQuestion.description,
            buggyCode: firstQuestion.buggyCode,
            difficulty: firstQuestion.difficulty,
            runAttemptsRemaining
        },
        progress: {
            current: 1,
            total: session.totalRequired
        }
    });
});

/**
 * GET /session/:sessionId/question
 * Get the next question
 */
app.get('/session/:sessionId/question', (req, res) => {
    const { sessionId } = req.params;

    if (!sessions.has(sessionId)) {
        return res.status(404).json({ error: 'Session not found' });
    }

    const question = getNextQuestion(sessionId);

    if (!question) {
        return res.json({ completed: true });
    }

    const queue = questionQueues.get(sessionId);
    const session = sessions.get(sessionId);

    // progress: number of attempted questions + 1
    const progress = {
        current: (session.questionsAttempted || 0) + 1,
        total: session.totalRequired || BASE_QUESTIONS
    };

    // ensure run count exists for the new question
    if (session && session.runCounts) {
        session.runCounts[question.id] = session.runCounts[question.id] || 0;
    }

    // determine remaining runs for this question
    const usedRuns = (session && session.runCounts && typeof session.runCounts[question.id] !== 'undefined') ? session.runCounts[question.id] : 0;
    const runAttemptsRemaining = Math.max(0, 3 - usedRuns);

    res.json({
        question: {
            id: question.id,
            title: question.title,
            description: question.description,
            buggyCode: question.buggyCode,
            difficulty: question.difficulty,
            runAttemptsRemaining
        },
        progress
    });
});

/**
 * POST /session/:sessionId/submit
 * Submit code and validate
 */
app.post('/session/:sessionId/submit', (req, res) => {
    const { sessionId } = req.params;
    const { code, questionId } = req.body;

    if (!sessions.has(sessionId)) {
        return res.status(404).json({ error: 'Session not found' });
    }

    const session = sessions.get(sessionId);
    const question = getQuestion(questionId, session.language);

    if (!question) {
        return res.status(404).json({ error: 'Question not found' });
    }

    // Execute the code
    const executionResult = executeCode(code, session.language);
    
    // Normalize line endings and trim for robust comparison (handles CRLF vs LF)
    const normalize = s => (s || '').replace(/\r\n/g, '\n').trim();
    const stdout = normalize(executionResult.output);
    const expectedOutput = normalize(question.expectedOutput);

    // Check if correct (only if execution was successful)
    const isCorrect = executionResult.success && stdout === expectedOutput;

    // Update queue and session
    const { session: updatedSession, isComplete } = handleSubmission(sessionId, questionId, isCorrect);

    res.json({
        isCorrect,
        output: executionResult.output,
        errors: executionResult.error || '',
        compileError: executionResult.compileError || false,
        explanation: question.explanation,
        score: updatedSession.score,
        questionsAttempted: updatedSession.questionsAttempted,
        questionsSolved: updatedSession.questionsSolved,
        totalRequired: updatedSession.totalRequired,
        penaltyCount: updatedSession.penaltyCount,
        testComplete: isComplete
    });
});

/**
 * POST /session/:sessionId/run
 * Run code without submitting (show output only)
 */

/**
 * POST /session/:sessionId/skip
 * User chooses to skip current question; treated as incorrect submission with penalty logic.
 */
app.post('/session/:sessionId/skip', (req, res) => {
    const { sessionId } = req.params;

    if (!sessions.has(sessionId)) {
        return res.status(404).json({ error: 'Session not found' });
    }

    const queue = questionQueues.get(sessionId);
    const session = sessions.get(sessionId);
    if (!queue || queue.currentQueue.length === 0) {
        return res.json({ completed: true });
    }

    const questionId = queue.currentQueue[0];
    // treat skip as wrong answer so handleSubmission will remove it and possibly add penalty
    const { session: updatedSession, isComplete } = handleSubmission(sessionId, questionId, false);

    res.json({
        skipped: true,
        score: updatedSession.score,
        questionsAttempted: updatedSession.questionsAttempted,
        questionsSolved: updatedSession.questionsSolved,
        totalRequired: updatedSession.totalRequired,
        penaltyCount: updatedSession.penaltyCount,
        testComplete: isComplete
    });
});

app.post('/session/:sessionId/run', (req, res) => {
    const { sessionId } = req.params;
    const { code, questionId } = req.body;

    if (!sessions.has(sessionId)) {
        return res.status(404).json({ error: 'Session not found' });
    }

    const session = sessions.get(sessionId);
    if (!questionId) {
        return res.status(400).json({ error: 'questionId is required' });
    }

    // initialize runCounts if missing
    session.runCounts = session.runCounts || {};
    session.runCounts[questionId] = session.runCounts[questionId] || 0;

    if (session.runCounts[questionId] >= 3) {
        return res.json({
            success: false,
            message: 'Maximum run attempts reached. Please submit your answer.',
            attemptsRemaining: 0,
            attemptsUsed: session.runCounts[questionId]
        });
    }

    // increment run counter for this question
    session.runCounts[questionId]++;

    const question = getQuestion(questionId, session.language);
    const executionResult = executeCode(code, session.language);

    const attemptsUsed = session.runCounts[questionId];
    const attemptsRemaining = Math.max(0, 3 - attemptsUsed);

    res.json({
        success: executionResult.success,
        output: executionResult.output,
        errors: executionResult.error || '',
        compileError: executionResult.compileError || false,
        attemptsUsed,
        attemptsRemaining
    });
});

/**
 * GET /session/:sessionId/stats
 * Get session statistics
 */
app.get('/session/:sessionId/stats', (req, res) => {
    const { sessionId } = req.params;

    if (!sessions.has(sessionId)) {
        return res.status(404).json({ error: 'Session not found' });
    }

    const session = sessions.get(sessionId);
    // if session hasn't been explicitly completed, treat this as a termination point
    if (!session.endTime) {
        session.endTime = Date.now();
    }
    const timespent = Math.round((session.endTime - session.startTime) / 1000);

    res.json({
        score: session.score,
        questionsAttempted: session.questionsAttempted,
        questionsSolved: session.questionsSolved,
        wrongCount: session.wrongCount || 0,
        penaltyCount: session.penaltyCount || 0,
        totalRequired: session.totalRequired || BASE_QUESTIONS,
        timeSpent: timespent,
        timespentFormatted: formatTime(timespent),
        language: session.language
    });
});

/**
 * GET /health
 * Health check
 */
app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ==================== UTILITY ====================

function formatTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${minutes}:${secs < 10 ? '0' : ''}${secs}`;
}

// ==================== ERROR HANDLING ====================

app.use((err, req, res, next) => {
    console.error('Error:', err);
    res.status(500).json({ error: 'Internal server error' });
});

// ==================== START SERVER ====================

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`\n🚀 Code Debugging Server Started`);
    console.log(`📍 http://localhost:${PORT}`);
    console.log(`\n📚 Languages: Python, C, Java`);
    console.log(`❓ Questions per language: 5`);
    console.log(`⏱️  Timer: 30 minutes`);
    console.log(`💾 Storage: In-Memory (No Database)\n`);
});

