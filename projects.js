// --- FIREBASE IMPORTS ---
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, doc, setDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// --- PROJECTS SCRIPT ---

let proData = {};
let firebase = { app: null, db: null, auth: null, userId: null, dataUnsubscribe: null };
let isFirebaseReady = false; 
let isInitialLoad = true;

const defaultProData = {
    projects: [
        { id: `proj-1`, name: "Personal Website", dateAdded: "2025-09-01", status: 'active', description: "Create a new portfolio using Three.js and modern CSS.", deadline: "2025-10-31", tasks: [{ id: `task-1`, text: "Design wireframes", done: true, priority: 3 }, { id: `task-2`, text: "Develop landing page", done: false, priority: 2 }] },
        { id: `proj-2`, name: "AI Productivity App", dateAdded: "2025-09-10", status: 'active', description: "Build a prototype for a voice-controlled dashboard.", deadline: "2025-12-15", tasks: [{ id: `task-3`, text: "Setup database schema", done: true, priority: 3 }, { id: `task-4`, text: "Implement voice commands", done: false, priority: 2 }, { id: `task-5`, text: "Deploy to test server", done: false, priority: 1 }] }
    ],
};

function escapeHtml(unsafe) {
    if (!unsafe) return '';
    return unsafe
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// --- DATA PERSISTENCE (HYBRID LOCAL + FIREBASE) ---
function saveData() {
    try {
        localStorage.setItem('proPlusData', JSON.stringify(proData));
    } catch (e) {
        console.error("Error saving data to localStorage:", e);
    }
    syncDataWithFirestore();
}

async function syncDataWithFirestore() {
    if (!firebase.userId || !isFirebaseReady) {
        if (!isFirebaseReady) console.log("Firebase not ready, skipping cloud sync.");
        return;
    }
    try {
        const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
        const docRef = doc(firebase.db, `artifacts/${appId}/users/${firebase.userId}/proPlusData`);
        await setDoc(docRef, proData, { merge: true });
    } catch (error) {
        console.error("Error syncing data to Firestore:", error);
    }
}

// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', () => {
    initializeFirebase();
    bindUniversalEventListeners();
});

function initializeFirebase() {
    try {
        const firebaseConfig = JSON.parse(typeof __firebase_config !== 'undefined' ? __firebase_config : '{}');
        firebase.app = initializeApp(firebaseConfig);
        firebase.db = getFirestore(firebase.app);
        firebase.auth = getAuth(firebase.app);

        onAuthStateChanged(firebase.auth, async (user) => {
            if (user) {
                firebase.userId = user.uid;
                await setupDataListener();
            } else {
                const token = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;
                try {
                    if (token) {
                        await signInWithCustomToken(firebase.auth, token);
                    } else {
                        await signInAnonymously(firebase.auth);
                    }
                } catch (e) {
                    console.error("Authentication failed, falling back to anonymous", e);
                    await signInAnonymously(firebase.auth);
                }
            }
        });
    } catch (e) {
        console.error("Firebase initialization failed. Using local fallback.", e);
        isFirebaseReady = false;
        loadDataFromLocalStorage();
        initializeAppUI();
    }
}

function loadDataFromLocalStorage() {
    try {
        const localData = localStorage.getItem('proPlusData');
        if (localData) {
            proData = JSON.parse(localData);
            console.log("Loaded data from local backup.");
        } else {
            proData = JSON.parse(JSON.stringify(defaultProData));
            console.log("No local backup found. Initializing with default data.");
        }
    } catch (e) {
        console.error("Failed to load or parse local data. Using default data.", e);
        proData = JSON.parse(JSON.stringify(defaultProData));
    }
}

async function setupDataListener() {
    if (firebase.dataUnsubscribe) firebase.dataUnsubscribe();

    const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
    const docRef = doc(firebase.db, `artifacts/${appId}/users/${firebase.userId}/proPlusData`);

    firebase.dataUnsubscribe = onSnapshot(docRef, (docSnap) => {
        if (docSnap.exists()) {
            console.log("Loaded data from Firestore.");
            const remoteData = docSnap.data();
            proData = {
                ...proData,
                ...(remoteData || {}),
            };
            localStorage.setItem('proPlusData', JSON.stringify(proData));
        } else {
            console.log("No data in Firestore. Checking local backup.");
            loadDataFromLocalStorage();
            isFirebaseReady = true;
            saveData(); 
        }

        if (isInitialLoad) {
            initializeAppUI();
            isInitialLoad = false;
        } else {
             // If data changes from another source, refresh the current view
             const projectsContainer = document.getElementById('projects-container');
             if (projectsContainer) {
                 handleFilterSortChange();
             }
        }
        isFirebaseReady = true;
    }, (error) => {
        console.error("Error listening to Firestore. Falling back to local data.", error);
        isFirebaseReady = false;
        loadDataFromLocalStorage();
        if (isInitialLoad) {
            initializeAppUI();
            isInitialLoad = false;
        }
    });
}

function initializeAppUI() {
    renderProjects();
}

function bindUniversalEventListeners() {
    const on = (id, evt, handler) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener(evt, handler);
    };

    on('project-form', 'submit', handleProjectFormSubmit);
    on('task-form', 'submit', handleTaskFormSubmit);

    document.getElementById('confirmation-modal')?.addEventListener('click', (e) => {
        const target = e.target.closest('button');
        if (!target) return;

        if (target.id === 'confirm-btn' && window.confirmAction) window.confirmAction();
        if (target.id === 'merge-btn' && window.importMergeAction) window.importMergeAction();
        if (target.id === 'overwrite-btn' && window.importOverwriteAction) window.importOverwriteAction();

        closeModal('confirmation-modal');
    });

    document.querySelectorAll('.modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                closeModal(overlay.closest('.modal-container').id);
            }
        });
    });

    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            document.querySelectorAll('.modal-container.visible').forEach(modal => {
                closeModal(modal.id);
            });
        }
    });
}


// --- PROJECTS PAGE ---
function updateAndRefreshProjects() {
    const hasContainer = !!document.getElementById('projects-container');
    if (hasContainer) handleFilterSortChange();
    saveData();
}

function renderProjects() {
    handleFilterSortChange();
}

window.handleFilterSortChange = () => {
    const container = document.getElementById('projects-container');
    if (!container) return;
    const filterValue = document.getElementById('project-status-filter').value;
    const sortValue = document.getElementById('project-sort').value;

    let projectsToDisplay = (proData.projects || []).filter(p => {
        const progress = p.tasks.length > 0 ? (p.tasks.filter(t => t.done).length / p.tasks.length) * 100 : 0;
        if (filterValue === 'completed') {
            return progress === 100 && p.status === 'active';
        }
        return p.status === filterValue;
    });

    projectsToDisplay.sort((a, b) => {
        switch (sortValue) {
            case 'deadline': return new Date(a.deadline) - new Date(b.deadline);
            case 'name_asc': return a.name.localeCompare(b.name);
            case 'name_desc': return b.name.localeCompare(a.name);
            case 'progress': {
                const progressA = a.tasks.length > 0 ? (a.tasks.filter(t => t.done).length / a.tasks.length) : 0;
                const progressB = b.tasks.length > 0 ? (b.tasks.filter(t => t.done).length / b.tasks.length) : 0;
                return progressB - progressA;
            }
            default: return 0;
        }
    });

    container.innerHTML = '';
    if (projectsToDisplay.length === 0) {
        container.innerHTML = `<div class="glass-card text-center p-8"><p class="text-secondary">No projects match the current filter.</p></div>`;
    } else {
        projectsToDisplay.forEach((p, index) => container.appendChild(createProjectCard(p, index)));
    }
}

function createProjectCard(project, index) {
    const card = document.createElement('div');
    card.className = 'glass-card p-6';
    card.style.setProperty('--animation-delay', `${index * 100}ms`);

    const deadline = new Date(project.deadline);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const timeDiff = deadline.getTime() - today.getTime();
    const dayDiff = Math.ceil(timeDiff / (1000 * 3600 * 24));

    if (project.status === 'active' && dayDiff < 0) {
        card.classList.add('deadline-overdue');
    } else if (project.status === 'active' && dayDiff <= 7) {
        card.classList.add('deadline-warning');
    }

    const progress = project.tasks.length > 0 ? Math.round((project.tasks.filter(t => t.done).length / project.tasks.length) * 100) : 0;

    const tasksHTML = project.tasks.sort((a, b) => b.priority - a.priority).map(task => `
        <div class="flex items-center justify-between py-2 border-b border-[--card-border]">
            <label for="${escapeHtml(task.id)}" class="flex items-center cursor-pointer text-sm">
                <input type="checkbox" id="${escapeHtml(task.id)}" ${task.done ? 'checked' : ''} onchange="toggleProjectTask('${escapeHtml(project.id)}', '${escapeHtml(task.id)}')" class="hidden">
                <span class="checkbox-custom ${task.done ? 'checked' : ''}"></span>
                <span class="priority-indicator priority-${escapeHtml(task.priority)}"></span>
                <span class="${task.done ? 'line-through text-secondary' : ''}">${escapeHtml(task.text)}</span>
            </label>
        </div>
    `).join('');

    let actionButtons = '';
    if (project.status === 'active') {
        actionButtons += `<button onclick='openModal("project-modal", proData.projects.find(p => p.id === "${escapeHtml(project.id)}"))' class="secondary-btn text-xs py-1 px-2">Edit</button>`;
        if (progress === 100) {
            actionButtons += `<button onclick="archiveProject('${escapeHtml(project.id)}')" class="secondary-btn text-xs py-1 px-2 ml-2">Archive</button>`;
        }
        actionButtons += `<button onclick="showConfirmation({ title: 'Delete Project?', message: 'Are you sure you want to delete this project?', confirmText: 'Delete' }, () => deleteProject('${escapeHtml(project.id)}'))" class="danger-btn text-xs py-1 px-2 ml-2">Delete</button>`;
    } else if (project.status === 'archived') {
        actionButtons = `<button onclick="unarchiveProject('${escapeHtml(project.id)}')" class="secondary-btn text-xs py-1 px-2">Restore</button>
                             <button onclick="showConfirmation({ title: 'Delete Permanently?', message: 'This will permanently delete the project and its tasks. This is irreversible.', confirmText: 'Delete' }, () => deleteProject('${escapeHtml(project.id)}'))" class="danger-btn text-xs py-1 px-2 ml-2">Delete Permanently</button>`;
    }

    const dateAdded = project.dateAdded ? new Date(project.dateAdded).toLocaleDateString() : 'N/A';
    const remainingDays = dayDiff >= 0 ? `${dayDiff} days remaining` : 'Overdue';

    card.innerHTML = `
        <div class="flex justify-between items-start">
            <div>
                <h3 class="text-xl font-semibold text-header tracking-tight">${escapeHtml(project.name)}</h3>
                <p class="text-sm text-secondary mt-1">${escapeHtml(project.description)}</p>
                <div class="flex items-center gap-4 mt-2 text-xs text-secondary">
                    <p>Added: ${dateAdded}</p>
                    <p>Deadline: ${escapeHtml(project.deadline)} (${remainingDays})</p>
                </div>
            </div>
            <div class="flex items-center">
                ${actionButtons}
            </div>
        </div>
        <div class="mt-4">
            <div class="flex justify-between items-baseline mb-1">
                <p class="text-sm">Progress (${project.tasks.filter(t => t.done).length}/${project.tasks.length})</p>
                <p class="text-sm font-semibold">${progress}%</p>
            </div>
            <div class="project-progress-bar"><div class="project-progress-inner" style="width: ${progress}%"></div></div>
        </div>
        <div class="mt-4 space-y-2">${project.status === 'active' ? tasksHTML : '<p class="text-sm text-secondary text-center">Project is archived. Restore to see tasks.</p>'}</div>
        ${project.status === 'active' ? `<button onclick="openModal('task-modal', { projectId: '${escapeHtml(project.id)}' })" class="secondary-btn w-full mt-4 text-sm">Add Task</button>` : ''}
    `;
    return card;
}

// --- FORM SUBMISSIONS ---
function handleProjectFormSubmit(e) {
    e.preventDefault();
    const id = document.getElementById('project-id').value;
    const existingProject = id ? proData.projects.find(p => p.id === id) : null;
    const newProject = {
        id: id || `proj-${Date.now()}`,
        name: document.getElementById('project-name').value,
        description: document.getElementById('project-description').value,
        deadline: document.getElementById('project-deadline').value,
        dateAdded: existingProject?.dateAdded || new Date().toISOString().split('T')[0],
        status: existingProject?.status || 'active',
        tasks: existingProject?.tasks || []
    };
    if (id) {
        proData.projects = proData.projects.map(p => p.id === id ? newProject : p);
    } else {
        if (!Array.isArray(proData.projects)) proData.projects = [];
        proData.projects.push(newProject);
    }
    updateAndRefreshProjects();
    closeModal('project-modal');
}

function handleTaskFormSubmit(e) {
    e.preventDefault();
    const projectId = document.getElementById('task-project-id').value;
    const project = proData.projects.find(p => p.id === projectId);
    if (project) {
        const newTask = {
            id: `task-${Date.now()}`,
            text: document.getElementById('task-text').value,
            done: false,
            priority: parseInt(document.getElementById('task-priority').value) || 2,
        };
        project.tasks.push(newTask);
        updateAndRefreshProjects();
    }
    closeModal('task-modal');
}

// Project Actions
window.toggleProjectTask = (projectId, taskId) => {
    const project = proData.projects.find(p => p.id === projectId);
    if (project) {
        const task = project.tasks.find(t => t.id === taskId);
        if (task) {
            task.done = !task.done;
            updateAndRefreshProjects();
        }
    }
};

window.deleteProject = (projectId) => {
    proData.projects = proData.projects.filter(p => p.id !== projectId);
    updateAndRefreshProjects();
};
window.archiveProject = (projectId) => {
    const project = proData.projects.find(p => p.id === projectId);
    if (project) {
        project.status = 'archived';
        updateAndRefreshProjects();
    }
};
window.unarchiveProject = (projectId) => {
    const project = proData.projects.find(p => p.id === projectId);
    if (project) {
        project.status = 'active';
        updateAndRefreshProjects();
    }
};

// Modal Controls
window.openModal = (modalId, data = null) => {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    const form = modal.querySelector('form');
    if(form) form.reset();

    const todayISO = new Date().toISOString().split('T')[0];
    document.getElementById('project-deadline').min = todayISO;

    if (data) {
        if (modalId === 'project-modal') {
            document.getElementById('project-id').value = data.id || '';
            document.getElementById('project-name').value = data.name || '';
            document.getElementById('project-description').value = data.description || '';
            document.getElementById('project-deadline').value = data.deadline || '';
            document.getElementById('project-modal-title').textContent = 'Edit Project';
        } else if (modalId === 'task-modal') {
            document.getElementById('task-project-id').value = data.projectId || '';
        }
    } else {
        if (modalId === 'project-modal') document.getElementById('project-modal-title').textContent = 'New Project';
    }

    modal.classList.add('visible');
}

window.closeModal = (modalId) => {
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.remove('visible');
}

window.showConfirmation = (options, callback) => {
    const { title, message, confirmText, isDanger = true, buttons } = options;

    const confirmationTitleEl = document.getElementById('confirmation-title');
    if (confirmationTitleEl) confirmationTitleEl.textContent = title || 'Confirm Action';

    const confirmationMessageEl = document.getElementById('confirmation-message');
    if (confirmationMessageEl) confirmationMessageEl.textContent = message;

    const buttonsContainer = document.getElementById('confirmation-buttons');

    window.confirmAction = null;
    window.importMergeAction = null;
    window.importOverwriteAction = null;

    if (buttons) {
        buttonsContainer.innerHTML = buttons;
    } else {
        buttonsContainer.innerHTML = `
            <button id="confirm-btn" class="${isDanger ? 'danger-btn' : 'pro-btn'} font-semibold py-2 px-8 rounded-lg">
                ${escapeHtml(confirmText || 'Confirm')}
            </button>
            <button id="cancel-btn" class="secondary-btn font-semibold py-2 px-8 rounded-lg">Cancel</button>
        `;
        window.confirmAction = callback;
    }

    openModal('confirmation-modal');
}
