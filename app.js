// AR Notes App - Main JavaScript

// State Management
const state = {
    currentView: 'home',
    userLocation: null,
    notes: [],
    cameraStream: null,
    arActive: false,
    selectedNote: null,
    deviceOrientation: { alpha: 0, beta: 0, gamma: 0 }
};

// DOM Elements
const elements = {
    views: {
        home: document.getElementById('homeView'),
        create: document.getElementById('createView'),
        ar: document.getElementById('arView')
    },
    buttons: {
        createNote: document.getElementById('createNoteBtn'),
        viewAr: document.getElementById('viewArBtn'),
        backFromCreate: document.getElementById('backFromCreate'),
        saveNote: document.getElementById('saveNoteBtn'),
        closeAr: document.getElementById('closeArBtn'),
        closeModal: document.getElementById('closeModal'),
        deleteNote: document.getElementById('deleteNoteBtn'),
        install: document.getElementById('installBtn'),
        dismiss: document.getElementById('dismissBtn')
    },
    lists: {
        nearby: document.getElementById('nearbyNotes'),
        myNotes: document.getElementById('myNotes')
    },
    counts: {
        nearby: document.getElementById('nearbyCount'),
        myNotes: document.getElementById('myNotesCount')
    },
    form: {
        noteText: document.getElementById('noteText'),
        privateNote: document.getElementById('privateNote'),
        locationInfo: document.getElementById('createLocationInfo')
    },
    ar: {
        video: document.getElementById('videoElement'),
        canvas: document.getElementById('arCanvas'),
        overlay: document.getElementById('arOverlay'),
        info: document.getElementById('arInfo')
    },
    modal: document.getElementById('noteModal'),
    modalContent: document.getElementById('modalContent'),
    locationStatus: document.getElementById('locationStatus'),
    installPrompt: document.getElementById('installPrompt')
};

// Initialize App
async function initApp() {
    console.log('Initializing AR Notes...');
    
    // Load notes from storage
    await loadNotes();
    
    // Get user location
    getUserLocation();
    
    // Setup event listeners
    setupEventListeners();
    
    // Setup device orientation for AR
    setupDeviceOrientation();
    
    // Check for install prompt
    setupPWA();
    
    // Render initial view
    renderNotes();
}

// PWA Setup
let deferredPrompt;

function setupPWA() {
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt = e;
        elements.installPrompt.classList.remove('hidden');
    });

    elements.buttons.install.addEventListener('click', async () => {
        if (!deferredPrompt) return;
        
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        
        if (outcome === 'accepted') {
            console.log('PWA installed');
        }
        
        deferredPrompt = null;
        elements.installPrompt.classList.add('hidden');
    });

    elements.buttons.dismiss.addEventListener('click', () => {
        elements.installPrompt.classList.add('hidden');
    });

    // Register Service Worker
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('sw.js')
            .then(reg => console.log('Service Worker registered', reg))
            .catch(err => console.log('Service Worker registration failed', err));
    }
}

// Load Notes from Storage
async function loadNotes() {
    try {
        const result = await window.storage.list('note:');
        if (result && result.keys) {
            const loadedNotes = await Promise.all(
                result.keys.map(async (key) => {
                    try {
                        const noteData = await window.storage.get(key);
                        return noteData ? JSON.parse(noteData.value) : null;
                    } catch (err) {
                        return null;
                    }
                })
            );
            state.notes = loadedNotes.filter(n => n !== null);
            console.log(`Loaded ${state.notes.length} notes`);
        }
    } catch (error) {
        console.log('No existing notes found');
        state.notes = [];
    }
}

// Get User Location
function getUserLocation() {
    if (!navigator.geolocation) {
        alert('Geolocation is not supported by your browser');
        return;
    }

    navigator.geolocation.getCurrentPosition(
        (position) => {
            state.userLocation = {
                lat: position.coords.latitude,
                lng: position.coords.longitude,
                accuracy: position.coords.accuracy
            };
            
            elements.locationStatus.classList.remove('hidden');
            elements.buttons.saveNote.disabled = false;
            
            updateLocationInfo();
            renderNotes();
            
            console.log('Location acquired:', state.userLocation);
        },
        (error) => {
            console.error('Location error:', error);
            alert('Please enable location access to use AR Notes');
        },
        {
            enableHighAccuracy: true,
            timeout: 27000,
            maximumAge: 30000
        }
    );

    // Watch position for continuous updates
    navigator.geolocation.watchPosition(
        (position) => {
            state.userLocation = {
                lat: position.coords.latitude,
                lng: position.coords.longitude,
                accuracy: position.coords.accuracy
            };
            renderNotes();
        },
        null,
        { enableHighAccuracy: true, maximumAge: 30000 }
    );
}

// Setup Device Orientation for AR
function setupDeviceOrientation() {
    if (window.DeviceOrientationEvent) {
        window.addEventListener('deviceorientation', (event) => {
            state.deviceOrientation = {
                alpha: event.alpha || 0,
                beta: event.beta || 0,
                gamma: event.gamma || 0
            };
        });
    }
}

// Calculate Distance between two coordinates (Haversine formula)
function calculateDistance(lat1, lng1, lat2, lng2) {
    const R = 6371e3; // Earth radius in meters
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lng2 - lng1) * Math.PI / 180;

    const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
              Math.cos(φ1) * Math.cos(φ2) *
              Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
}

// Calculate Bearing
function calculateBearing(lat1, lng1, lat2, lng2) {
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δλ = (lng2 - lng1) * Math.PI / 180;

    const y = Math.sin(Δλ) * Math.cos(φ2);
    const x = Math.cos(φ1) * Math.sin(φ2) -
              Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
    
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

// Format Distance
function formatDistance(meters) {
    if (meters < 1000) {
        return `${Math.round(meters)}m`;
    }
    return `${(meters / 1000).toFixed(1)}km`;
}

// Format Time
function formatTime(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now - date;
    
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);
    
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return `${days}d ago`;
}

// Get Nearby Notes
function getNearbyNotes() {
    if (!state.userLocation) return [];
    
    return state.notes
        .filter(note => {
            if (note.isPrivate) return false;
            const distance = calculateDistance(
                state.userLocation.lat,
                state.userLocation.lng,
                note.location.lat,
                note.location.lng
            );
            return distance <= 100; // Within 100 meters
        })
        .map(note => ({
            ...note,
            distance: calculateDistance(
                state.userLocation.lat,
                state.userLocation.lng,
                note.location.lat,
                note.location.lng
            ),
            bearing: calculateBearing(
                state.userLocation.lat,
                state.userLocation.lng,
                note.location.lat,
                note.location.lng
            )
        }))
        .sort((a, b) => a.distance - b.distance);
}

// Get My Notes
function getMyNotes() {
    return state.notes
        .map(note => ({
            ...note,
            distance: state.userLocation ? calculateDistance(
                state.userLocation.lat,
                state.userLocation.lng,
                note.location.lat,
                note.location.lng
            ) : null
        }))
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
}

// Render Notes
function renderNotes() {
    const nearbyNotes = getNearbyNotes();
    const myNotes = getMyNotes();
    
    // Update counts
    elements.counts.nearby.textContent = nearbyNotes.length;
    elements.counts.myNotes.textContent = myNotes.length;
    
    // Render nearby notes
    if (nearbyNotes.length === 0) {
        elements.lists.nearby.innerHTML = `
            <div class="empty-state">
                <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                </svg>
                <p>No notes nearby</p>
                <p class="text-sm">Be the first to leave one!</p>
            </div>
        `;
    } else {
        elements.lists.nearby.innerHTML = nearbyNotes.map(note => createNoteCard(note)).join('');
    }
    
    // Render my notes
    if (myNotes.length === 0) {
        elements.lists.myNotes.innerHTML = `
            <div class="empty-state">
                <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                </svg>
                <p>You haven't created any notes yet</p>
            </div>
        `;
    } else {
        elements.lists.myNotes.innerHTML = myNotes.map(note => createNoteCard(note, true)).join('');
    }
    
    // Add click listeners
    document.querySelectorAll('.note-card').forEach(card => {
        card.addEventListener('click', () => {
            const noteId = card.dataset.noteId;
            showNoteDetail(noteId);
        });
    });
}

// Create Note Card HTML
function createNoteCard(note, showPrivate = false) {
    const badges = [];
    
    if (note.distance !== null) {
        badges.push(`<span class="note-card-badge distance">${formatDistance(note.distance)}</span>`);
    }
    
    if (note.isPrivate && showPrivate) {
        badges.push(`<span class="note-card-badge private">Private</span>`);
    }
    
    return `
        <div class="note-card" data-note-id="${note.id}">
            <div class="note-card-header">
                <div>${badges.join('')}</div>
            </div>
            <div class="note-card-text">${escapeHtml(note.text)}</div>
            <div class="note-card-meta">
                <span>${formatTime(note.timestamp)}</span>
                <span>${note.author}</span>
            </div>
        </div>
    `;
}

// Escape HTML
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Show Note Detail
function showNoteDetail(noteId) {
    const note = state.notes.find(n => n.id === noteId);
    if (!note) return;
    
    state.selectedNote = note;
    
    const distance = note.distance !== null ? formatDistance(note.distance) : 'Unknown';
    
    elements.modalContent.innerHTML = `
        <div style="margin-bottom: 1rem;">
            <div style="display: flex; gap: 0.5rem; margin-bottom: 1rem;">
                ${note.isPrivate ? '<span class="note-card-badge private">Private</span>' : ''}
                <span class="note-card-badge distance">${distance}</span>
            </div>
            <p style="font-size: 1.1rem; line-height: 1.6; margin-bottom: 1rem;">${escapeHtml(note.text)}</p>
            <div style="font-size: 0.9rem; color: var(--text-light);">
                <p>Created: ${formatTime(note.timestamp)}</p>
                <p>Author: ${note.author}</p>
                <p>Location: ${note.location.lat.toFixed(6)}, ${note.location.lng.toFixed(6)}</p>
            </div>
        </div>
    `;
    
    elements.buttons.deleteNote.classList.remove('hidden');
    elements.modal.classList.remove('hidden');
}

// Create Note
async function createNote() {
    const text = elements.form.noteText.value.trim();
    const isPrivate = elements.form.privateNote.checked;
    
    if (!text || !state.userLocation) {
        alert('Please enter a message and ensure location is enabled');
        return;
    }
    
    const note = {
        id: Date.now().toString(),
        text: text,
        location: {
            lat: state.userLocation.lat,
            lng: state.userLocation.lng
        },
        isPrivate: isPrivate,
        timestamp: new Date().toISOString(),
        author: 'You'
    };
    
    try {
        await window.storage.set(`note:${note.id}`, JSON.stringify(note));
        state.notes.push(note);
        
        // Reset form
        elements.form.noteText.value = '';
        elements.form.privateNote.checked = false;
        
        // Switch to home view
        switchView('home');
        renderNotes();
        
        alert('Note created successfully!');
    } catch (error) {
        console.error('Failed to save note:', error);
        alert('Failed to save note. Please try again.');
    }
}

// Delete Note
async function deleteNote() {
    if (!state.selectedNote) return;
    
    if (!confirm('Are you sure you want to delete this note?')) return;
    
    try {
        await window.storage.delete(`note:${state.selectedNote.id}`);
        state.notes = state.notes.filter(n => n.id !== state.selectedNote.id);
        
        elements.modal.classList.add('hidden');
        state.selectedNote = null;
        renderNotes();
        
        alert('Note deleted successfully!');
    } catch (error) {
        console.error('Failed to delete note:', error);
        alert('Failed to delete note. Please try again.');
    }
}

// Update Location Info
function updateLocationInfo() {
    if (!state.userLocation) {
        elements.form.locationInfo.innerHTML = '<p>Getting location...</p>';
        return;
    }
    
    elements.form.locationInfo.innerHTML = `
        <p style="font-weight: 600; margin-bottom: 0.5rem;">Current Location</p>
        <p>Latitude: ${state.userLocation.lat.toFixed(6)}</p>
        <p>Longitude: ${state.userLocation.lng.toFixed(6)}</p>
        <p>Accuracy: ±${Math.round(state.userLocation.accuracy)}m</p>
    `;
}

// Switch View
function switchView(viewName) {
    Object.values(elements.views).forEach(view => view.classList.remove('active'));
    elements.views[viewName].classList.add('active');
    state.currentView = viewName;
    
    if (viewName === 'ar') {
        startAR();
    } else if (state.currentView === 'ar') {
        stopAR();
    }
}

// Start AR
async function startAR() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment', width: 1280, height: 720 },
            audio: false
        });
        
        elements.ar.video.srcObject = stream;
        state.cameraStream = stream;
        state.arActive = true;
        
        // Setup AR canvas
        const canvas = elements.ar.canvas;
        const ctx = canvas.getContext('2d');
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        
        // Start AR rendering
        renderAR();
        
        console.log('AR started');
    } catch (error) {
        console.error('Camera error:', error);
        alert('Camera access denied. Please enable camera permissions.');
        switchView('home');
    }
}

// Stop AR
function stopAR() {
    if (state.cameraStream) {
        state.cameraStream.getTracks().forEach(track => track.stop());
        state.cameraStream = null;
    }
    state.arActive = false;
    
    const canvas = elements.ar.canvas;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    console.log('AR stopped');
}

// Render AR
function renderAR() {
    if (!state.arActive) return;
    
    const nearbyNotes = getNearbyNotes().filter(note => note.distance <= 50);
    
    elements.ar.overlay.innerHTML = '';
    
    if (nearbyNotes.length === 0) {
        elements.ar.info.textContent = 'No notes nearby - move around to discover notes';
    } else {
        elements.ar.info.textContent = `${nearbyNotes.length} note${nearbyNotes.length > 1 ? 's' : ''} nearby`;
        
        nearbyNotes.forEach(note => {
            const bearing = note.bearing;
            const deviceHeading = state.deviceOrientation.alpha;
            const relativeBearing = (bearing - deviceHeading + 360) % 360;
            
            // Calculate position on screen
            const screenWidth = window.innerWidth;
            const x = (relativeBearing / 360) * screenWidth;
            const y = window.innerHeight / 2;
            
            // Create AR marker
            const marker = document.createElement('div');
            marker.className = 'ar-note-marker';
            marker.style.left = `${x}px`;
            marker.style.top = `${y}px`;
            
            marker.innerHTML = `
                <div class="ar-note-pin">
                    <div style="font-size: 0.8rem; margin-bottom: 0.25rem;">${formatDistance(note.distance)}</div>
                    <div style="font-size: 0.9rem;">${escapeHtml(note.text.substring(0, 30))}${note.text.length > 30 ? '...' : ''}</div>
                </div>
            `;
            
            marker.addEventListener('click', () => {
                showNoteDetail(note.id);
            });
            
            elements.ar.overlay.appendChild(marker);
        });
    }
    
    requestAnimationFrame(renderAR);
}

// Setup Event Listeners
function setupEventListeners() {
    // Navigation
    elements.buttons.createNote.addEventListener('click', () => {
        updateLocationInfo();
        switchView('create');
    });
    
    elements.buttons.viewAr.addEventListener('click', () => {
        switchView('ar');
    });
    
    elements.buttons.backFromCreate.addEventListener('click', () => {
        switchView('home');
    });
    
    elements.buttons.closeAr.addEventListener('click', () => {
        switchView('home');
    });
    
    // Actions
    elements.buttons.saveNote.addEventListener('click', createNote);
    elements.buttons.deleteNote.addEventListener('click', deleteNote);
    
    // Modal
    elements.buttons.closeModal.addEventListener('click', () => {
        elements.modal.classList.add('hidden');
        state.selectedNote = null;
    });
    
    elements.modal.addEventListener('click', (e) => {
        if (e.target === elements.modal) {
            elements.modal.classList.add('hidden');
            state.selectedNote = null;
        }
    });
    
    // Form validation
    elements.form.noteText.addEventListener('input', () => {
        elements.buttons.saveNote.disabled = !elements.form.noteText.value.trim() || !state.userLocation;
    });
}

// Initialize app when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
} else {
    initApp();
}