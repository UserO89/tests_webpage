const PRODUCTS_URL = 'data/products.json';

let catalog = null;
let currentSubject = null;
let currentQuestionIndex = 0;
let selectedAnswers = {};
let currentTest = null;
let currentAttempt = null;

function getAttemptsStorageKey() {
    return `quiz_attempts_${currentSubject?.id || 'default'}`;
}

function loadCatalog() {
    fetch(PRODUCTS_URL)
        .then(response => {
            if (!response.ok) {
                throw new Error('products.json was not found');
            }

            return response.json();
        })
        .then(data => {
            catalog = data;
            showSubjectSelection();
        })
        .catch(error => {
            showMessage(`Nepodarilo sa nacitat katalog: ${error.message}`, 'incorrect');
        });
}

function loadAutotest(testConfig) {
    fetch(testConfig.path)
        .then(response => {
            if (!response.ok) {
                throw new Error(`${testConfig.label} was not found`);
            }

            return response.json();
        })
        .then(data => {
            data.questions = shuffleArray(data.questions.map((question, index) => ({
                ...question,
                originalIndex: index,
            }))).map(question => ({
                ...question,
                answers: shuffleArray(question.answers),
            }));

            currentTest = data;
            currentQuestionIndex = 0;
            selectedAnswers = {};
            currentAttempt = createAttempt(testConfig, data);
            saveCurrentAttempt();
            displayCurrentQuestion();
        })
        .catch(error => {
            showMessage(`Nepodarilo sa nacitat test: ${error.message}`, 'incorrect');
        });
}

function createAttempt(testConfig, testData) {
    return {
        attemptId: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        subjectId: currentSubject.id,
        subjectTitle: currentSubject.title,
        testId: testConfig.id,
        testLabel: testConfig.label,
        autotest: testData.autotest,
        startedAt: new Date().toISOString(),
        finishedAt: null,
        status: 'in_progress',
        questionCount: testData.questions.length,
        currentQuestionIndex: 0,
        score: null,
        questions: testData.questions.map((question, index) => ({
            index,
            originalIndex: question.originalIndex,
            question: question.question,
            image: question.image || null,
            images: getQuestionImages(question),
            answers: question.answers,
            correctAnswer: question.correct_answer,
            selectedAnswers: [],
            isCorrect: false,
            answeredAt: null,
        })),
        events: [
            {
                type: 'started',
                at: new Date().toISOString(),
            },
        ],
    };
}

function getQuestionImages(question) {
    if (Array.isArray(question.images) && question.images.length) {
        return question.images;
    }

    return question.image ? [question.image] : [];
}

function shuffleArray(array) {
    return array
        .map(value => ({ value, sort: Math.random() }))
        .sort((a, b) => a.sort - b.sort)
        .map(({ value }) => value);
}

function getStoredAttempts() {
    try {
        return JSON.parse(localStorage.getItem(getAttemptsStorageKey())) || [];
    } catch (error) {
        return [];
    }
}

function saveCurrentAttempt() {
    if (!currentAttempt) {
        return;
    }

    const attempts = getStoredAttempts();
    const existingIndex = attempts.findIndex(attempt => attempt.attemptId === currentAttempt.attemptId);

    if (existingIndex >= 0) {
        attempts[existingIndex] = currentAttempt;
    } else {
        attempts.push(currentAttempt);
    }

    localStorage.setItem(getAttemptsStorageKey(), JSON.stringify(attempts, null, 2));
}

function updateAttemptQuestion(index) {
    const question = currentTest.questions[index];
    const selected = selectedAnswers[index] || [];
    const correct = question.correct_answer;
    const isCorrect = isAnswerCorrect(selected, correct);

    currentAttempt.currentQuestionIndex = currentQuestionIndex;
    currentAttempt.questions[index].selectedAnswers = [...selected];
    currentAttempt.questions[index].isCorrect = isCorrect;
    currentAttempt.questions[index].answeredAt = selected.length ? new Date().toISOString() : null;
    currentAttempt.events.push({
        type: 'answer_changed',
        at: new Date().toISOString(),
        questionIndex: index,
        selectedAnswers: [...selected],
        isCorrect,
    });

    saveCurrentAttempt();
}

function finishAttempt() {
    const correctCount = currentAttempt.questions.filter(question => question.isCorrect).length;
    const percent = Math.round((correctCount / currentAttempt.questionCount) * 100);

    currentAttempt.status = 'finished';
    currentAttempt.finishedAt = new Date().toISOString();
    currentAttempt.score = {
        correct: correctCount,
        total: currentAttempt.questionCount,
        percent,
    };
    currentAttempt.events.push({
        type: 'finished',
        at: currentAttempt.finishedAt,
        score: currentAttempt.score,
    });

    saveCurrentAttempt();
    return currentAttempt.score;
}

function showSubjectSelection() {
    const questionContainer = document.getElementById('question-container');
    const resultContainer = document.getElementById('result-container');

    questionContainer.innerHTML = '';
    resultContainer.innerHTML = '';
    currentSubject = null;
    currentTest = null;
    currentAttempt = null;

    const subjectSelectionDiv = document.createElement('div');
    subjectSelectionDiv.className = 'test-selection';
    subjectSelectionDiv.innerHTML = `
        <div class="section-title">
            <h2>Vyberte predmet</h2>
            <p>Testy su nacitane z priecinka data.</p>
        </div>
        <div class="test-list">
            ${catalog.subjects.map(subject => `
                <button class="test-option" data-subject-id="${subject.id}">
                    ${subject.title}
                </button>
            `).join('')}
        </div>
    `;
    questionContainer.appendChild(subjectSelectionDiv);

    document.querySelectorAll('.test-option').forEach(option => {
        option.addEventListener('click', () => {
            currentSubject = catalog.subjects.find(subject => subject.id === option.dataset.subjectId);
            showTestSelection();
        });
    });
}

function showTestSelection() {
    const questionContainer = document.getElementById('question-container');
    const resultContainer = document.getElementById('result-container');
    const attempts = getStoredAttempts();

    questionContainer.innerHTML = '';
    resultContainer.innerHTML = '';
    currentTest = null;
    currentAttempt = null;

    const testSelectionDiv = document.createElement('div');
    testSelectionDiv.className = 'test-selection';
    testSelectionDiv.innerHTML = `
        <div class="section-title">
            <h2>${currentSubject.title}</h2>
            <p>Odpovede sa ukladaju automaticky do JSON historie v tomto prehliadaci.</p>
        </div>
        <div class="test-list">
            ${currentSubject.tests.map(test => `
                <button class="test-option" data-test-id="${test.id}">
                    ${test.label}
                </button>
            `).join('')}
        </div>
        <div class="attempt-tools">
            <button class="secondary-button" id="back-to-subjects">Spat na predmety</button>
            <button class="secondary-button" id="download-all-attempts" ${attempts.length ? '' : 'disabled'}>
                Stiahnut vsetky pokusy JSON
            </button>
            <span>${attempts.length} ulozenych pokusov</span>
        </div>
    `;
    questionContainer.appendChild(testSelectionDiv);

    document.querySelectorAll('.test-option').forEach(option => {
        option.addEventListener('click', () => {
            const test = currentSubject.tests.find(item => String(item.id) === option.dataset.testId);
            loadAutotest(test);
        });
    });

    document.getElementById('back-to-subjects').addEventListener('click', showSubjectSelection);

    const downloadAllButton = document.getElementById('download-all-attempts');
    if (downloadAllButton) {
        downloadAllButton.addEventListener('click', () => {
            downloadJson(getStoredAttempts(), `${currentSubject.id}-quiz-attempts.json`);
        });
    }
}

function displayCurrentQuestion() {
    const questionContainer = document.getElementById('question-container');
    const resultContainer = document.getElementById('result-container');
    const question = currentTest.questions[currentQuestionIndex];
    const questionImages = getQuestionImages(question);

    currentAttempt.currentQuestionIndex = currentQuestionIndex;
    saveCurrentAttempt();

    questionContainer.innerHTML = '';
    resultContainer.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'quiz-header';
    header.innerHTML = `
        <button id="back-button">Spat na vyber testu</button>
        <div class="quiz-meta">
            <strong>${currentAttempt.testLabel}</strong>
            <span>Otazka ${currentQuestionIndex + 1} z ${currentTest.questions.length}</span>
        </div>
        <button class="secondary-button" id="download-current-attempt">Stiahnut JSON</button>
    `;
    questionContainer.appendChild(header);

    const progress = document.createElement('div');
    progress.className = 'progress-bar';
    progress.innerHTML = `<span style="width: ${((currentQuestionIndex + 1) / currentTest.questions.length) * 100}%"></span>`;
    questionContainer.appendChild(progress);

    const navigator = document.createElement('div');
    navigator.className = 'question-nav';
    navigator.innerHTML = currentTest.questions.map((_, index) => {
        const selected = selectedAnswers[index] || [];
        const state = index === currentQuestionIndex ? 'active' : selected.length ? 'answered' : '';

        return `<button class="${state}" data-question-index="${index}">${index + 1}</button>`;
    }).join('');
    questionContainer.appendChild(navigator);

    const questionElement = document.createElement('div');
    questionElement.className = 'question';
    questionElement.innerHTML = `
        <h3>${currentQuestionIndex + 1}. ${question.question}</h3>
        ${questionImages.map((image, index) => `<img class="question-image" src="${image}" alt="Obrazok k otazke ${currentQuestionIndex + 1}.${index + 1}">`).join('')}
        <div class="hint">Mozete vybrat jednu alebo viac odpovedi.</div>
        <div class="answers"></div>
    `;
    questionContainer.appendChild(questionElement);

    const answersContainer = questionElement.querySelector('.answers');
    question.answers.forEach(answer => {
        const option = document.createElement('button');
        option.type = 'button';
        option.className = 'answer-option';
        option.textContent = answer;
        option.dataset.answer = answer;

        if ((selectedAnswers[currentQuestionIndex] || []).includes(answer)) {
            option.classList.add('selected');
        }

        option.addEventListener('click', () => {
            toggleAnswer(answer);
        });

        answersContainer.appendChild(option);
    });

    const controls = document.createElement('div');
    controls.className = 'question-controls';
    controls.innerHTML = `
        <button class="secondary-button" id="prev-question" ${currentQuestionIndex === 0 ? 'disabled' : ''}>Predchadzajuca</button>
        <button id="next-question">${currentQuestionIndex === currentTest.questions.length - 1 ? 'Dokoncit test' : 'Dalsia'}</button>
    `;
    questionContainer.appendChild(controls);

    document.getElementById('back-button').addEventListener('click', showTestSelection);
    document.getElementById('download-current-attempt').addEventListener('click', () => {
        downloadJson(currentAttempt, `${currentSubject.id}-${currentAttempt.testId}-${currentAttempt.attemptId}.json`);
    });
    document.getElementById('prev-question').addEventListener('click', () => {
        goToQuestion(currentQuestionIndex - 1);
    });
    document.getElementById('next-question').addEventListener('click', () => {
        if (currentQuestionIndex === currentTest.questions.length - 1) {
            showFinalResults();
        } else {
            goToQuestion(currentQuestionIndex + 1);
        }
    });

    document.querySelectorAll('.question-nav button').forEach(button => {
        button.addEventListener('click', () => {
            goToQuestion(Number(button.dataset.questionIndex));
        });
    });

    updateQuestionFeedback();
}

function toggleAnswer(answer) {
    if (!selectedAnswers[currentQuestionIndex]) {
        selectedAnswers[currentQuestionIndex] = [];
    }

    if (selectedAnswers[currentQuestionIndex].includes(answer)) {
        selectedAnswers[currentQuestionIndex] = selectedAnswers[currentQuestionIndex].filter(item => item !== answer);
    } else {
        selectedAnswers[currentQuestionIndex].push(answer);
    }

    updateAttemptQuestion(currentQuestionIndex);
    displayCurrentQuestion();
}

function goToQuestion(index) {
    if (index < 0 || index >= currentTest.questions.length) {
        return;
    }

    currentQuestionIndex = index;
    displayCurrentQuestion();
}

function updateQuestionFeedback() {
    const resultContainer = document.getElementById('result-container');
    const question = currentTest.questions[currentQuestionIndex];
    const selected = selectedAnswers[currentQuestionIndex] || [];
    const correct = question.correct_answer;
    const hasIncorrect = selected.some(answer => !correct.includes(answer));
    const allCorrectSelected = correct.every(answer => selected.includes(answer));

    document.querySelectorAll('.answer-option').forEach(option => {
        option.classList.remove('correct', 'incorrect');

        if (selected.length === 0) {
            return;
        }

        if (option.classList.contains('selected') && !correct.includes(option.dataset.answer)) {
            option.classList.add('incorrect');
        }

        if (!hasIncorrect && allCorrectSelected && correct.includes(option.dataset.answer)) {
            option.classList.add('correct');
        }
    });

    if (!selected.length) {
        resultContainer.innerHTML = '<div class="result neutral">Vyberte odpoved.</div>';
    } else if (hasIncorrect) {
        resultContainer.innerHTML = '<div class="result incorrect">Nespravna odpoved.</div>';
    } else if (allCorrectSelected) {
        resultContainer.innerHTML = '<div class="result correct">Spravna odpoved.</div>';
    } else {
        resultContainer.innerHTML = '<div class="result partial">Vyberte vsetky spravne odpovede.</div>';
    }
}

function isAnswerCorrect(selectedAnswer, correctAnswer) {
    return Array.isArray(selectedAnswer) &&
        selectedAnswer.length === correctAnswer.length &&
        selectedAnswer.every(answer => correctAnswer.includes(answer));
}

function showFinalResults() {
    const questionContainer = document.getElementById('question-container');
    const resultContainer = document.getElementById('result-container');
    const score = finishAttempt();

    questionContainer.innerHTML = `
        <div class="final-results">
            <h2>Koniec testu</h2>
            <p>Spravne odpovede: ${score.correct} z ${score.total}</p>
            <p>Uspesnost: ${score.percent}%</p>
            <div class="final-actions">
                <button id="restart-quiz">Spat na vyber testu</button>
                <button class="secondary-button" id="download-final-attempt">Stiahnut JSON pokusu</button>
            </div>
        </div>
    `;
    resultContainer.innerHTML = '';

    document.getElementById('restart-quiz').addEventListener('click', showTestSelection);
    document.getElementById('download-final-attempt').addEventListener('click', () => {
        downloadJson(currentAttempt, `${currentSubject.id}-${currentAttempt.testId}-${currentAttempt.attemptId}.json`);
    });
}

function downloadJson(data, fileName) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

function showMessage(message, type) {
    const resultContainer = document.getElementById('result-container');
    resultContainer.innerHTML = `<div class="result ${type}">${message}</div>`;
}

loadCatalog();
