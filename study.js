let state = {
    store: {},
    selectedDate: new Date(),
    fourMonthWindow: [],
    filter: {
        text: '',
        subject: '',
        status: ''
    },
    sort: 'priority', // 'priority', 'durationMinutes', 'createdAt'
    cardBeingDragged: null
};

const localStorageKey = 'studyCardsV1';
const todayISOString = (new Date()).toISOString().split('T')[0];

function dateKey(date) {
    const d = new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function loadState() {
    try {
        const data = localStorage.getItem(localStorageKey);
        state.store = data ? JSON.parse(data) : {};
        migrateState();
    } catch (e) {
        console.error("Failed to load or parse study data from localStorage. Resetting.", e);
        state.store = {};
    }
}

function saveState() {
    localStorage.setItem(localStorageKey, JSON.stringify(state.store));
}

function migrateState() {
    for (const date in state.store) {
        state.store[date].forEach(card => {
            card.tags = card.tags || [];
            card.checklist = card.checklist || [];
        });
    }
}

function generateMonthGrid(year, month) {
    const firstDay = new Date(year, month, 1);
    const startingDay = firstDay.getDay(); // 0 is Sunday, 1 is Monday
    const numDays = new Date(year, month + 1, 0).getDate();
    const grid = [];

    // Correct starting point for the grid based on week start (Monday)
    const emptyDaysCount = startingDay === 0 ? 6 : startingDay - 1;

    for (let i = 0; i < emptyDaysCount; i++) {
        grid.push({ date: null });
    }

    for (let i = 1; i <= numDays; i++) {
        const date = new Date(year, month, i);
        const hasCards = (state.store[dateKey(date)]?.length || 0) > 0;
        grid.push({ date, inMonth: true, isToday: dateKey(date) === todayISOString, hasCards });
    }

    const remainingCells = 42 - grid.length;
    for (let i = 0; i < remainingCells; i++) {
        grid.push({ date: null });
    }

    return grid.slice(0, 42); // Ensure a consistent 6x7 grid
}

function renderAll() {
    loadState(); // Ensure state is loaded before rendering
    renderMiniCalendar();
    renderToolbar();
    renderCards();
}

function renderMiniCalendar() {
    const container = document.getElementById('mini-calendar');
    if (!container) return;
    
    // Compute 4-month window
    const windowStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const windowEnd = new Date(windowStart.getFullYear(), windowStart.getMonth() + 3, 0);
    state.fourMonthWindow = [windowStart, windowEnd];

    const currentMonth = state.selectedDate.getMonth();
    const currentYear = state.selectedDate.getFullYear();
    const monthName = state.selectedDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

    const isPrevDisabled = state.selectedDate.getTime() <= new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
    const isNextDisabled = state.selectedDate.getTime() >= windowEnd.getTime();

    let calendarHTML = `
        <div class="flex justify-between items-center mb-4">
            <button onclick="prevMonth()" class="secondary-btn py-1 px-2 text-sm" ${isPrevDisabled ? 'disabled' : ''} aria-label="Previous month">←</button>
            <span class="text-xl font-semibold">${monthName}</span>
            <button onclick="nextMonth()" class="secondary-btn py-1 px-2 text-sm" ${isNextDisabled ? 'disabled' : ''} aria-label="Next month">→</button>
        </div>
        <div class="study-grid mb-2 text-sm text-secondary font-medium">
            <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>
        </div>
        <div class="study-grid" id="calendar-grid"></div>
    `;
    container.innerHTML = calendarHTML;
    
    const calendarGrid = document.getElementById('calendar-grid');
    const daysInMonth = generateMonthGrid(currentYear, currentMonth);

    daysInMonth.forEach(day => {
        const dayDiv = document.createElement('div');
        const dayDate = day.date;
        dayDiv.className = 'study-day-card';
        if (dayDate) {
            dayDiv.textContent = dayDate.getDate();
            dayDiv.setAttribute('data-date', dateKey(dayDate));
            if (dateKey(dayDate) === dateKey(state.selectedDate)) {
                dayDiv.classList.add('selected');
            }
            if (day.isToday) {
                dayDiv.classList.add('today');
            }
            if (day.hasCards) {
                dayDiv.classList.add('has-cards');
            }
            if (dayDate.getTime() < windowStart.getTime() || dayDate.getTime() > windowEnd.getTime()) {
                 dayDiv.classList.add('opacity-50', 'cursor-not-allowed', 'no-hover');
            } else {
                 dayDiv.classList.remove('no-hover');
                 dayDiv.onclick = () => selectDay(dayDate);
            }
            
            // Check for cards to determine border style
            if (!day.hasCards) {
                 dayDiv.classList.add('no-cards');
            }

        } else {
            dayDiv.classList.add('invisible');
        }
        calendarGrid.appendChild(dayDiv);
    });
}

function prevMonth() {
    state.selectedDate = new Date(state.selectedDate.getFullYear(), state.selectedDate.getMonth() - 1, 1);
    renderAll();
}

function nextMonth() {
    state.selectedDate = new Date(state.selectedDate.getFullYear(), state.selectedDate.getMonth() + 1, 1);
    renderAll();
}

function selectDay(date) {
    state.selectedDate = date;
    renderAll();
}

function renderToolbar() {
    const toolbar = document.getElementById('study-toolbar');
    if (!toolbar) return;

    toolbar.innerHTML = `
        <div class="text-lg font-semibold text-header">
            ${state.selectedDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
        </div>
        <div class="flex flex-wrap items-center gap-2">
            <input type="text" id="search-cards" class="pro-input text-sm" placeholder="Search cards..." value="${state.filter.text}">
            <select id="sort-cards" class="pro-input text-sm">
                <option value="priority" ${state.sort === 'priority' ? 'selected' : ''}>Sort by Priority</option>
                <option value="durationMinutes" ${state.sort === 'durationMinutes' ? 'selected' : ''}>Sort by Duration</option>
                <option value="createdAt" ${state.sort === 'createdAt' ? 'selected' : ''}>Sort by Recently Added</option>
            </select>
            <button onclick="openCardModal()" class="pro-btn text-sm">Add Card</button>
        </div>
    `;

    document.getElementById('search-cards')?.addEventListener('input', (e) => {
        state.filter.text = e.target.value;
        renderCards();
    });
    document.getElementById('sort-cards')?.addEventListener('change', (e) => {
        state.sort = e.target.value;
        renderCards();
    });
}

function renderCards() {
    const container = document.getElementById('cards-container');
    if (!container) return;

    const key = dateKey(state.selectedDate);
    let cards = state.store[key] || [];

    // Filter cards
    const query = state.filter.text.toLowerCase();
    cards = cards.filter(card => {
        const titleMatch = card.title?.toLowerCase().includes(query);
        const tagsMatch = card.tags?.some(tag => tag.toLowerCase().includes(query));
        const notesMatch = card.notes?.toLowerCase().includes(query);
        return titleMatch || tagsMatch || notesMatch;
    });

    // Sort cards
    cards.sort((a, b) => {
        if (state.sort === 'priority') return (b.priority || 0) - (a.priority || 0);
        if (state.sort === 'durationMinutes') return (b.durationMinutes || 0) - (a.durationMinutes || 0);
        if (state.sort === 'createdAt') return new Date(b.createdAt) - new Date(a.createdAt);
        return 0;
    });

    if (cards.length === 0) {
        container.innerHTML = `<div class="glass-card text-center p-8 text-secondary">
            <p class="text-lg font-semibold mb-2">No study cards for this day.</p>
            <p>Click "Add Card" to create your first one.</p>
        </div>`;
        return;
    }

    container.innerHTML = cards.map(card => {
        const progress = card.checklist?.length ? 
            Math.round((card.checklist.filter(c => c.done).length / card.checklist.length) * 100) :
            (card.status === 'done' ? 100 : 0);
        
        const cardClass = `study-card glass-card status-${card.status}`;
        const progressClass = progress === 100 ? 'complete' : 'in-progress';
        
        const tagsHTML = card.tags.map(tag => `<span class="text-xs bg-[--card-bg] py-1 px-2 rounded-full">${tag}</span>`).join('');
        
        const checklistHTML = card.checklist.map((item, index) => `
            <label class="study-card-checklist-item">
                <input type="checkbox" ${item.done ? 'checked' : ''} onchange="toggleChecklistItem('${key}', '${card.id}', ${index})" class="hidden">
                <span class="checkbox-custom ${item.done ? 'checked' : ''}"></span>
                <span class="text-sm ${item.done ? 'line-through text-secondary' : ''}">${escapeHtml(item.text)}</span>
            </label>
        `).join('');

        return `
            <div id="card-${card.id}" class="${cardClass}">
                <div class="flex justify-between items-start">
                    <div>
                        <h4 class="text-lg font-bold">${escapeHtml(card.title)}</h4>
                        <p class="text-xs text-secondary mt-1">${escapeHtml(card.subject)}</p>
                    </div>
                    <div class="flex items-center gap-2 text-xs text-secondary">
                        <button onclick="openCardModal('${key}', '${card.id}')" class="secondary-btn py-1 px-2">Edit</button>
                        <button onclick="deleteCard('${key}', '${card.id}')" class="danger-btn py-1 px-2">Delete</button>
                    </div>
                </div>
                <div class="flex flex-wrap gap-2 mt-2">${tagsHTML}</div>
                <div class="my-4">
                    <div class="study-progress-bar">
                        <div class="progress-fill ${progressClass}" style="width: ${progress}%;"></div>
                    </div>
                    <p class="text-xs text-secondary mt-1">${progress}% Complete</p>
                </div>
                <div class="space-y-1">${checklistHTML}</div>
            </div>
        `;
    }).join('');
}

function openCardModal(dayKey = dateKey(state.selectedDate), cardId = null) {
    const modal = document.getElementById('card-modal');
    const form = document.getElementById('card-form');
    form.reset();

    document.getElementById('card-id').value = '';
    document.getElementById('card-date').value = dayKey;
    document.getElementById('checklist-container').innerHTML = '';
    
    let card = null;
    if (cardId) {
        card = state.store[dayKey]?.find(c => c.id === cardId);
    }
    
    if (card) {
        document.getElementById('card-id').value = card.id;
        document.getElementById('card-title').value = card.title;
        document.getElementById('card-subject').value = card.subject || '';
        document.getElementById('card-tags').value = card.tags?.join(', ') || '';
        document.getElementById('card-status').value = card.status;
        document.getElementById('card-duration').value = card.durationMinutes || '';
        document.getElementById('card-priority').value = card.priority || 3;
        document.getElementById('card-resources').value = card.resources || '';
        document.getElementById('card-notes').value = card.notes || '';
        renderChecklist(card.checklist);
    }

    modal.showModal();
}

function renderChecklist(checklist) {
    const container = document.getElementById('checklist-container');
    container.innerHTML = '';
    if (!checklist) return;
    
    checklist.forEach((item, index) => {
        const itemDiv = document.createElement('div');
        itemDiv.className = 'flex items-center gap-2';
        itemDiv.innerHTML = `
            <input type="text" value="${escapeHtml(item.text)}" class="pro-input flex-grow text-sm" onchange="editChecklistItem(this, ${index})">
            <button type="button" onclick="removeChecklistItem(this, ${index})" class="danger-btn text-xs py-1 px-2">&times;</button>
        `;
        container.appendChild(itemDiv);
    });
}

document.getElementById('add-checklist-item')?.addEventListener('click', () => {
    const container = document.getElementById('checklist-container');
    const itemDiv = document.createElement('div');
    itemDiv.className = 'flex items-center gap-2';
    itemDiv.innerHTML = `
        <input type="text" placeholder="New checklist item" class="pro-input flex-grow text-sm">
        <button type="button" class="danger-btn text-xs py-1 px-2">&times;</button>
    `;
    itemDiv.querySelector('button').onclick = () => itemDiv.remove();
    container.appendChild(itemDiv);
});

document.getElementById('card-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const isEditing = document.getElementById('card-id').value !== '';
    const dayKey = document.getElementById('card-date').value;
    const cardId = document.getElementById('card-id').value || `sc_${Date.now()}`;
    const now = new Date().toISOString();
    
    const checklistItems = Array.from(document.querySelectorAll('#checklist-container input')).map(el => {
        const existingCard = state.store[dayKey]?.find(c => c.id === cardId);
        const existingItem = existingCard?.checklist.find(item => item.text === el.value) || {done: false};
        return { text: el.value, done: existingItem.done };
    });

    const newCard = {
        id: cardId,
        title: document.getElementById('card-title').value,
        subject: document.getElementById('card-subject').value,
        tags: document.getElementById('card-tags').value.split(',').map(s => s.trim()).filter(s => s),
        status: document.getElementById('card-status').value,
        durationMinutes: parseInt(document.getElementById('card-duration').value) || 0,
        priority: parseInt(document.getElementById('card-priority').value) || 3,
        resources: document.getElementById('card-resources').value,
        notes: document.getElementById('card-notes').value,
        checklist: checklistItems,
        createdAt: isEditing ? state.store[dayKey]?.find(c => c.id === cardId)?.createdAt : now,
        updatedAt: now,
    };
    
    if (!state.store[dayKey]) {
        state.store[dayKey] = [];
    }
    
    if (isEditing) {
        state.store[dayKey] = state.store[dayKey].map(c => c.id === cardId ? newCard : c);
    } else {
        state.store[dayKey].push(newCard);
    }
    
    saveState();
    closeModal('card-modal');
    renderAll();
});

window.toggleChecklistItem = (dayKey, cardId, index) => {
    const card = state.store[dayKey]?.find(c => c.id === cardId);
    if (card && card.checklist?.[index]) {
        card.checklist[index].done = !card.checklist[index].done;
        saveState();
        renderAll();
    }
}

window.deleteCard = (dayKey, cardId) => {
    state.store[dayKey] = state.store[dayKey].filter(c => c.id !== cardId);
    if (state.store[dayKey].length === 0) {
        delete state.store[dayKey];
    }
    saveState();
    renderAll();
}

function closeModal(modalId) {
    document.getElementById(modalId)?.close();
}

// Initial render call
document.addEventListener('DOMContentLoaded', () => {
    renderAll();
    // Use the native dialog element for modal functionality
    const modal = document.getElementById('card-modal');
    modal.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeModal('card-modal');
        }
    });
});

// Utility for search and filter
function escapeHtml(unsafe) {
    if (!unsafe) return '';
    return unsafe
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

window.exportJson = () => {
    const dataStr = JSON.stringify(state.store, null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `study_cards_backup_${todayISOString}.json`;
    a.click();
    URL.revokeObjectURL(url);
}

window.importJson = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const importedData = JSON.parse(e.target.result);
            if (typeof importedData === 'object' && !Array.isArray(importedData)) {
                // Simple merge, no deep de-duplication
                state.store = { ...state.store, ...importedData };
                saveState();
                renderAll();
            } else {
                console.error("Invalid JSON format for import.");
            }
        } catch (err) {
            console.error("Failed to read or parse imported JSON file.", err);
        }
    };
    reader.readAsText(file);
    event.target.value = null;
}
