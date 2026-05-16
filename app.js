/* =============================================
   LIGTAS – Local Integrated Geo-Tracking Alert System
   Application Logic
   ============================================= */

'use strict';

// ── Constants ──────────────────────────────────────────
const CATBALOGAN = { lat: 11.7749, lng: 124.8874 }; // Catbalogan City center
const RADIUS_KM  = 10;  // 10 km radius
const DB_KEY     = 'ligtas_admins'; // Now specifically for admins
const REPORTS_KEY = 'ligtas_reports';
const ACTIVITY_KEY = 'ligtas_activity';
const SESSION_KEY = 'ligtas_session';
const THEME_KEY  = 'ligtas_theme';

// ── State ──────────────────────────────────────────────
let currentUser  = null;
let isGuest      = false;
let locationGranted = false;
let isInCatbalogan  = false;
let locationWatcher = null;
let currentCoords = null;
let reportImageData = null;
let currentWeatherData = null;
let safetySliderInterval = null;
let currentResetCode = '';
let forgotPasswordStage = 1; // 1 for email/code, 2 for new password

// ── Utility: haversine distance ────────────────────────
function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 +
            Math.cos(lat1 * Math.PI/180) * Math.cos(lat2 * Math.PI/180) *
            Math.sin(dLng/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

// ── Storage helpers ────────────────────────────────────
function getUsers() {
  return JSON.parse(localStorage.getItem(DB_KEY) || '{}');
}
function saveUsers(users) {
  localStorage.setItem(DB_KEY, JSON.stringify(users));
}
function getSession() {
  return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
}
function saveSession(user) {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
}
function clearSession() {
  sessionStorage.removeItem(SESSION_KEY);
}

// ── Toast ──────────────────────────────────────────────
function showToast(msg, dur = 2800) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), dur);
}

// ── Modal ──────────────────────────────────────────────
function showModal(title, body) {
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalBody').textContent  = body;
  document.getElementById('modalOverlay').style.display = 'flex';
}
function closeModal() {
  document.getElementById('modalOverlay').style.display = 'none';
}

// ── Activity Logging ───────────────────────────────────
function addActivity(msg) {
  const logs = JSON.parse(localStorage.getItem(ACTIVITY_KEY) || '[]');
  logs.unshift({ msg, timestamp: new Date().toLocaleString() });
  // Keep only last 15 activities
  localStorage.setItem(ACTIVITY_KEY, JSON.stringify(logs.slice(0, 15)));
}

// ── Password toggle ────────────────────────────────────
function togglePw(id, btn) {
  const inp = document.getElementById(id);
  if (inp.type === 'password') { inp.type = 'text'; btn.textContent = '🙈'; }
  else { inp.type = 'password'; btn.textContent = '👁'; }
}

// ── Password Strength Logic ────────────────────────────
function checkPasswordStrength(pw) {
  const bar = document.getElementById('strengthBar');
  const txt = document.getElementById('strengthText');
  if (!bar || !txt) return;

  if (!pw) {
    bar.style.width = '0';
    txt.textContent = '';
    txt.style.color = '';
    return;
  }

  let strength = 0;
  if (pw.length >= 8) strength++;
  if (/[A-Z]/.test(pw) && /[0-9]/.test(pw)) strength++;
  if (/[^A-Za-z0-9]/.test(pw)) strength++;

  bar.className = 'strength-bar';
  if (pw.length < 6) {
    bar.classList.add('strength-low');
    txt.textContent = 'Weak';
    txt.style.color = 'var(--color-danger)';
  } else if (strength < 2) {
    bar.classList.add('strength-med');
    txt.textContent = 'Medium';
    txt.style.color = 'var(--color-warning)';
  } else {
    bar.classList.add('strength-strong');
    txt.textContent = 'Strong';
    txt.style.color = 'var(--safe-green)';
  }
}

// ── Theme ──────────────────────────────────────────────
function initTheme() {
  const saved = localStorage.getItem(THEME_KEY) || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  const btn = document.getElementById('themeToggle');
  if (btn) btn.textContent = saved === 'dark' ? '☀️' : '🌙';
  const logo = document.querySelector('.nav-logo-img');
  if (logo) logo.src = saved === 'dark' ? 'logo/darkmode.png' : 'logo/lightmode.png';
}
function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme');
  const next = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem(THEME_KEY, next);
  document.getElementById('themeToggle').textContent = next === 'dark' ? '☀️' : '🌙';
  const logo = document.querySelector('.nav-logo-img');
  if (logo) logo.src = next === 'dark' ? 'logo/darkmode.png' : 'logo/lightmode.png';
}

// ── Auth screens ───────────────────────────────────────
function showScreen(id) {
  document.querySelectorAll('.auth-screen').forEach(s => s.classList.remove('active'));
  const el = document.getElementById(id);
  if (el) el.classList.add('active');
  // Reset errors when switching
  document.querySelectorAll('.form-error').forEach(e => e.style.display = 'none');
  document.querySelectorAll('.auth-card').forEach(card => card.style.transform = ''); // Reset tilt

  // Toggle the back button visibility: show only on loginScreen
  const backBtn = document.getElementById('unifiedBackBtn');
  if (backBtn) {
    backBtn.style.display = (id === 'loginScreen') ? 'flex' : 'none';
  }
}

function setError(id, msg) {
  const el = document.getElementById(id);
  el.textContent = msg;
  el.style.display = msg ? 'block' : 'none';
}

// ── Admin Register ─────────────────────────────────────
function handleAdminRegister() {
  const name     = document.getElementById('regName').value.trim();
  const username = document.getElementById('regUsername').value.trim();
  const email    = document.getElementById('regEmail').value.trim().toLowerCase();
  const password = document.getElementById('regPassword').value;

  setError('regError', '');

  if (!name || !username || !email || !password) {
    return setError('regError', '⚠️ All fields are required.');
  }
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
    return setError('regError', '⚠️ Username must be 3-20 characters (letters, numbers, underscore).');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return setError('regError', '⚠️ Please enter a valid email address.');
  }
  if (password.length < 8) {
    return setError('regError', '⚠️ Password must be at least 8 characters.');
  }

  const users = getUsers();
  if (users[email]) return setError('regError', '⚠️ An account with this email already exists.');
  if (Object.values(users).some(u => u.username === username)) {
    return setError('regError', '⚠️ Username is already taken.');
  }

  users[email] = { name, username, email, password, createdAt: Date.now() };
  saveUsers(users);
  showToast('✅ Account created! Please log in.');
  addActivity(`New admin account created: ${username}`);
  showScreen('loginScreen'); // Redirect to Admin Login
}

// ── Admin Login ────────────────────────────────────────
function handleAdminLogin() {
  const identifier = document.getElementById('loginEmail').value.trim().toLowerCase();
  const password   = document.getElementById('loginPassword').value;

  setError('loginError', '');
  if (!identifier || !password) {
    return setError('loginError', '⚠️ Please enter your email/username and password.');
  }

  const users = getUsers();
  // Check by email (key) first, then search values for a matching username
  let user = users[identifier];
  if (!user) {
    user = Object.values(users).find(u => u.username?.toLowerCase() === identifier);
  }

  if (!user || user.password !== password) {
    return setError('loginError', '❌ Invalid identifier or password.');
  }

  user.isAdmin = true;
  currentUser = user;
  document.body.classList.add('admin-mode'); // Add admin-mode class
  saveSession(user);
  addActivity(`Admin ${user.username} logged in`);
  launchApp();
}

// ── Forgot Password Logic ──────────────────────────────
function handleForgotPassword() {
  // Reset to stage 1 and clear inputs/errors
  forgotPasswordStage = 1;
  document.getElementById('forgotEmail').value = '';
  document.getElementById('forgotCode').value = '';
  document.getElementById('forgotNewPw').value = '';
  document.getElementById('forgotConfirmPw').value = '';
  setError('forgotError', '');
  setError('forgotPwStage2Error', '');

  // Show stage 1 elements, hide stage 2 elements
  document.getElementById('forgotPwStage1').style.display = 'block';
  document.getElementById('forgotPwStage2').style.display = 'none';
  document.getElementById('forgotCodeGroup').style.display = 'none';
  document.getElementById('generateCodeBtn').style.display = 'block';
  document.getElementById('verifyCodeBtn').style.display = 'none';
  document.getElementById('resetCodeDisplay').textContent = '';
  currentResetCode = ''; // Clear previous code

  showScreen('forgotPwScreen');
}

function generateAndDisplayCode() {
  const email = document.getElementById('forgotEmail').value.trim().toLowerCase();
  setError('forgotError', '');

  if (!email) {
    return setError('forgotError', '⚠️ Please enter your registered email address.');
  }

  const users = getUsers();
  const user = users[email];
  if (!user) {
    return setError('forgotError', '❌ This email is not registered.');
  }

  // Generate random 6-character code
  currentResetCode = Math.random().toString(36).substring(2, 8).toUpperCase();
  document.getElementById('resetCodeDisplay').textContent = currentResetCode;

  // Show code input and verify button
  document.getElementById('forgotCodeGroup').style.display = 'block';
  document.getElementById('generateCodeBtn').style.display = 'none';
  document.getElementById('verifyCodeBtn').style.display = 'block';
  showToast('✅ Verification code generated. Please copy and paste it.');
}

function verifyCode() {
  const email = document.getElementById('forgotEmail').value.trim().toLowerCase();
  const inputCode = document.getElementById('forgotCode').value.trim().toUpperCase();
  setError('forgotError', '');

  if (!email || !inputCode) {
    return setError('forgotError', '⚠️ Please enter your email and the verification code.');
  }

  if (inputCode !== currentResetCode) {
    return setError('forgotError', '❌ Invalid verification code.');
  }

  // Verification successful, move to stage 2
  forgotPasswordStage = 2;
  document.getElementById('forgotPwStage1').style.display = 'none';
  document.getElementById('forgotPwStage2').style.display = 'block';
  setError('forgotError', ''); // Clear any previous errors from stage 1
  showToast('✅ Code verified. Please set your new password.');
}

function submitPasswordReset() {
  const email = document.getElementById('forgotEmail').value.trim().toLowerCase();
  const newPw = document.getElementById('forgotNewPw').value;
  const confirmPw = document.getElementById('forgotConfirmPw').value;
  
  setError('forgotPwStage2Error', ''); // Use a specific error for stage 2

  if (!newPw || !confirmPw) {
    return setError('forgotPwStage2Error', '⚠️ Please enter and confirm your new password.');
  }

  if (newPw !== confirmPw) {
    return setError('forgotPwStage2Error', '❌ Passwords do not match.');
  }

  if (newPw.length < 8) {
    return setError('forgotPwStage2Error', '⚠️ Password must be at least 8 characters.');
  }

  const users = getUsers();
  const user = users[email]; // User should already be validated by now, but good to check again
  if (!user) {
    // This case should ideally not happen if stage 1 was successful, but as a fallback
    return setError('forgotPwStage2Error', '❌ User not found. Please restart the process.');
  }

  // Update password and save
  users[email].password = newPw;
  saveUsers(users);
  
  showToast(`✅ Success! Your username is: ${user.username}`);
  addActivity(`Password reset for: ${user.username}`);
  showScreen('loginScreen');
}

// ── Citizen Access ─────────────────────────────────────
function handleCitizenAccess() {
  const name = document.getElementById('citizenName').value.trim();
  if (!name) return setError('citizenError', '⚠️ Please enter your name to continue.');
  currentUser = { name: name, username: 'guest', isAdmin: false };
  isGuest = true;
  document.body.classList.remove('admin-mode');
  document.body.classList.add('citizen-mode'); // Add citizen-mode class
  saveSession(currentUser);
  launchApp();
}

// ── Logout ─────────────────────────────────────────────
function handleLogout() {
  if (locationWatcher) navigator.geolocation.clearWatch(locationWatcher);
  clearSession();
  currentUser = null;
  isGuest = false;
  isInCatbalogan = false;
  document.body.classList.remove('admin-mode');
  document.body.classList.remove('citizen-mode');
  document.getElementById('mainApp').style.display = 'none';
  document.getElementById('authOverlay').style.display = 'none';
  // Return to Landing Page
  showLandingPage();
  showToast('👋 Logged out successfully.');
}

// ── App launch ─────────────────────────────────────────
function launchApp() {
  hideLandingPage();
  document.getElementById('authOverlay').style.display = 'none';
  document.getElementById('mainApp').style.display = 'flex'; // Show main app container
  populateUserUI();
  requestNotifications();
  checkLocation();
  
  if (currentUser.isAdmin) {
    document.body.classList.add('admin-mode');
    document.body.classList.remove('citizen-mode');
    navTo('admin'); // Admin goes to admin dashboard
  } else {
    document.body.classList.add('citizen-mode');
    document.body.classList.remove('admin-mode');
    navTo('dashboard'); // Citizen goes to citizen dashboard
  }
  setTimeout(initSOSFeedback, 500);
  setTimeout(initSafetySlider, 800);
}

function populateUserUI() {
  if (!currentUser) return;

  const sidebarAvatar = document.getElementById('sidebarAvatar');
  const profileAvatar = document.getElementById('profileAvatar');
  
  if (currentUser.isAdmin && sidebarAvatar) { // Check if sidebar elements exist
    const sidebarName = document.getElementById('sidebarName');
    const sidebarUsername = document.getElementById('sidebarUsername');
    if (sidebarName) sidebarName.textContent = currentUser.name + " (Admin)";
    if (sidebarUsername) sidebarUsername.textContent = currentUser.username ? currentUser.username : '';
  }
  // Always set header full name if present
  const headerFullName = document.getElementById('header-full-name');
  if (headerFullName) headerFullName.textContent = currentUser.username || currentUser.name || '';

  // Avatar display: prefer actual image if available, otherwise initials
  if (currentUser.avatar) {
    const imgHtml = `<img src="${currentUser.avatar}" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">`;
    if (sidebarAvatar) sidebarAvatar.innerHTML = imgHtml;
    if (profileAvatar) profileAvatar.innerHTML = imgHtml;
  } else {
    const initials = String(currentUser.name || '').split(' ').map(w => w[0] || '').join('').slice(0,2).toUpperCase() || 'JD';
    if (sidebarAvatar) sidebarAvatar.textContent = initials;
    if (profileAvatar) profileAvatar.textContent = initials;
  }

  if (isGuest && sidebarAvatar) { // Check if sidebar elements exist
    const sidebarName = document.getElementById('sidebarName');
    const sidebarUsername = document.getElementById('sidebarUsername');
    if (sidebarName) sidebarName.textContent = currentUser.name;
    if (sidebarUsername) sidebarUsername.textContent = 'Citizen User';
  }
  
  // Profile Form
  const profileNameInput = document.getElementById('profileNameInput');
  const profileUsernameInput = document.getElementById('profileUsernameInput');
  if (profileNameInput) profileNameInput.value = currentUser.name || '';
  if (profileUsernameInput) profileUsernameInput.value = currentUser.username || '';
  const profileEmailLocked = document.getElementById('profileEmailLocked');
  if (profileEmailLocked) profileEmailLocked.value = currentUser.email || '';

  // Populate Medical & Emergency Info
  const bloodType = document.getElementById('profileBloodType');
  const allergies = document.getElementById('profileAllergies');
  const ice = document.getElementById('profileIceContact');
  if (bloodType) bloodType.value = currentUser.bloodType || '';
  if (allergies) allergies.value = currentUser.medicalConditions || '';
  if (ice) ice.value = currentUser.emergencyContact || '';

  // Header: we only show full name and role badge in header (no username)
  const headerRole = document.querySelector('.profile-role .user-role-badge');
  if (headerRole) headerRole.textContent = (currentUser.isAdmin ? 'admin' : 'user');
}

// ── Update Profile Logic ──────────────────────────────
function updateProfile() {
  const name = document.getElementById('profileNameInput').value.trim();
  const username = document.getElementById('profileUsernameInput').value.trim();
  const bloodType = document.getElementById('profileBloodType').value;
  const medical = document.getElementById('profileAllergies').value.trim();
  const ice = document.getElementById('profileIceContact').value.trim();

  if (!name || !username) {
    return showToast('⚠️ Name and Username are required.');
  }

  // Update current user state
  currentUser.name = name;
  currentUser.username = username;
  currentUser.bloodType = bloodType;
  currentUser.medicalConditions = medical;
  currentUser.emergencyContact = ice;

  // Persist to Local Storage if Admin
  if (!isGuest && currentUser.email) {
    const users = getUsers();
    if (users[currentUser.email]) {
      users[currentUser.email] = { ...users[currentUser.email], ...currentUser };
      saveUsers(users);
    }
  }

  saveSession(currentUser);
  populateUserUI();
  showToast('✅ Profile updated successfully!');
  addActivity('Updated profile information');
}

// ── Profile Image Upload ──────────────────────────────
function handleAvatarUpload(input) {
  if (input.files && input.files[0]) {
    const file = input.files[0];
    if (file.size > 2 * 1024 * 1024) { // 2MB Limit
      return showToast('⚠️ Image too large. Max 2MB.');
    }
    const reader = new FileReader();
    reader.onload = function(e) {
      currentUser.avatar = e.target.result;
      // Update stored user only if we have an email key
      try {
        const users = getUsers();
        if (currentUser.email && users[currentUser.email]) {
          users[currentUser.email].avatar = currentUser.avatar;
          saveUsers(users);
        }
      } catch (err) {
        console.warn('Could not save avatar to users store', err);
      }
      saveSession(currentUser);
      populateUserUI();
      showToast('✅ Profile picture updated!');
    };
    reader.readAsDataURL(file);
  }
}

// ── Location ───────────────────────────────────────────
function checkLocation() {
  const pill   = document.getElementById('locationPill');

  pill.textContent = '📍 Checking...';
  pill.className = 'location-pill checking'; // Add checking class for visual feedback

  if (!navigator.geolocation) {
    setLocationStatus(false, 'GPS not supported');
    return;
  }

  // Clear previous watcher
  if (locationWatcher) navigator.geolocation.clearWatch(locationWatcher);

  locationWatcher = navigator.geolocation.watchPosition(
    pos => {
      const { latitude, longitude } = pos.coords;
      currentCoords = { lat: latitude, lng: longitude };
      const dist = haversine(latitude, longitude, CATBALOGAN.lat, CATBALOGAN.lng);
      const inside = dist <= RADIUS_KM;
      setLocationStatus(inside, `${dist.toFixed(1)} km from Catbalogan`);
      notifyLocationStatus(inside);
      fetchWeather(latitude, longitude);
    },
    err => {
      let msg = 'Location access denied';
      if (err.code === 2) msg = 'Location unavailable';
      if (err.code === 3) msg = 'Location timed out';
      // If GPS fails, we keep the content visible as a fallback
      setLocationStatus(true, msg + " (Offline/Manual Mode)");
    },
    { enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 }
  );
}

function setLocationStatus(inside, detail) {
  const pill   = document.getElementById('locationPill');
  const denied = document.getElementById('accessDenied');
  const content= document.getElementById('emergencyContent');
  const sosSection = document.querySelector('.sos-section');

  isInCatbalogan = (inside === true); // Ensure boolean

  if (inside === true) {
    // SAFE / INSIDE
    pill.textContent = '📍 Catbalogan City';
    pill.className = 'location-pill safe';
    denied.style.display = 'none';
    sosSection?.classList.add('is-inside');
  } else if (inside === false) {
    // OUTSIDE
    pill.textContent = '🚫 Outside Area';
    pill.className = 'location-pill denied';
    sosSection?.classList.remove('is-inside');
    denied.style.display = 'block';
    content.style.display = 'none'; // Hide emergency content if outside
  } else {
    // ERROR / NULL
    pill.textContent = '📍 ' + detail;
    pill.className = 'location-pill';
    sosSection?.classList.remove('is-inside');
    // Show emergency content with a warning for GPS errors
    denied.style.display = 'none';
    content.style.display = 'block'; // Keep emergency content visible even with error
    showToast('⚠️ Could not verify location. Enable GPS for full access.');
  }
}

// ── Notifications ──────────────────────────────────────
function requestNotifications() {
  if (!('Notification' in window)) return;
  if (Notification.permission === 'default') {
    Notification.requestPermission().then(perm => {
      if (perm === 'granted') {
        sendNotification('LIGTAS Active 🛡️', 'Emergency services are ready. Stay safe!');
      }
    });
  }
}

function sendNotification(title, body) {
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, { body, icon: 'assets/logo.png', badge: 'assets/logo.png' });
  } catch(e) {}
}

let locationNotified = false;
function notifyLocationStatus(inside) {
  if (locationNotified) return;
  locationNotified = true;
  if (inside) {
    sendNotification('📍 Location Verified', 'You are within Catbalogan City. All emergency features are active.');
    showToast('Successfully verified location!');
  } else if (inside === false) { // Only show this if explicitly outside
    sendNotification('🚫 Outside Service Area', 'Emergency features disabled. You are outside Catbalogan City.');
    showToast('🚫 Outside Catbalogan City');
  }
}

// ── Navigation ─────────────────────────────────────────
function navTo(page) {
  // Close sidebar for mobile
  closeSidebar();

  const adminPages = ['admin', 'admin-reports', 'admin-history'];
  if (adminPages.includes(page) && !currentUser?.isAdmin) {
    page = 'dashboard';
    showToast('⚠️ Admin access required.');
  }

  document.querySelectorAll('.page').forEach(p => {
    const targetPage = p.id.replace(/^page-/, '');
    if (targetPage === page) {
      p.style.display = 'block';
      p.classList.add('active');
    } else {
      p.style.display = 'none';
      p.classList.remove('active');
    }
  });

  document.querySelectorAll('.sidebar-link').forEach(l => {
    l.classList.toggle('active', l.dataset.page === page);
  });

  updateAdminViews(page);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function updateAdminViews(page) {
  if (page === 'admin') renderAdminDashboard();
  if (page === 'admin-reports') renderPendingReports();
  if (page === 'admin-history') renderResolvedReports();
  if (page === 'profile') populateUserUI();
}

// ── Sidebar ────────────────────────────────────────────
function toggleSidebar() {
  const sb = document.getElementById('sidebar');
  const ov = document.getElementById('sidebarOverlay');
  const btnIcon = document.querySelector('.nav-menu-btn i');
  const isOpen = sb.classList.toggle('open');
  
  ov.classList.toggle('open', isOpen);
  document.body.classList.toggle('sidebar-is-open', isOpen);

  // Palitan ang icon ng arrow base sa direksyon ng slide
  if (btnIcon) {
    btnIcon.className = isOpen ? 'ti ti-x' : 'ti ti-menu-2';
  }

  if (window.innerWidth <= 768) {
    document.body.style.overflow = isOpen ? 'hidden' : '';
  }
}
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarOverlay').classList.remove('open');
  document.body.style.overflow = '';
  const btnIcon = document.querySelector('.nav-menu-btn i');
  if (btnIcon) btnIcon.className = 'ti ti-menu-2';
}

// ── Navigation & Landing ───────────────────────────────
function showLandingPage() {
  const lp = document.getElementById('landingPage');
  if (lp) lp.classList.remove('hidden');
}

function hideLandingPage() {
  const lp = document.getElementById('landingPage');
  if (lp) lp.classList.add('hidden');
}

function goToAdmin() {
  hideLandingPage();
  document.getElementById('authOverlay').style.display = 'flex';
  showScreen('loginScreen');
}

function goToCitizen() {
  hideLandingPage();
  currentUser = { name: 'Citizen', username: 'guest', isAdmin: false };
  isGuest = true;
  launchApp();
}

// ── Incident Reporting ─────────────────────────────────
function openReportModal() {
  const locText = document.getElementById('incidentLocationText');
  if (currentCoords) {
    locText.textContent = `${currentCoords.lat.toFixed(5)}, ${currentCoords.lng.toFixed(5)}`;
  } else {
    locText.textContent = "Detecting GPS...";
  }

  // Populate Admin Dropdown from stored users
  const adminSelect = document.getElementById('incidentAdmin');
  if (adminSelect) {
    const users = getUsers();
    adminSelect.innerHTML = '<option value="">Select Admin Officer</option>';
    Object.values(users).forEach(u => {
      const opt = document.createElement('option');
      opt.value = u.username;
      opt.textContent = `${u.name} (@${u.username})`;
      adminSelect.appendChild(opt);
    });
  }

  // Show or hide the name field based on guest status
  const guestGroup = document.getElementById('guestNameGroup');
  if (guestGroup) {
    guestGroup.style.display = isGuest ? 'block' : 'none';
  }

  document.getElementById('reportModal').style.display = 'flex';
}

function closeReportModal() {
  document.getElementById('reportModal').style.display = 'none';
  document.getElementById('incidentDesc').value = '';
  document.getElementById('incidentBrgy').value = '';
  reportImageData = null;
  const preview = document.getElementById('reportImagePreview');
  if (preview) {
    preview.innerHTML = '<span class="upload-icon">📷</span><span class="upload-text">Tap to take or upload a photo</span>';
  }
}

function handleReportImageUpload(input) {
  if (input.files && input.files[0]) {
    const reader = new FileReader();
    reader.onload = e => {
      reportImageData = e.target.result;
      document.getElementById('reportImagePreview').innerHTML = `<img src="${reportImageData}" style="width:100%; height:100%; object-fit:cover; border-radius:var(--radius-sm);">`;
    };
    reader.readAsDataURL(input.files[0]);
  }
}

function submitIncidentReport() {
  const reporterName = document.getElementById('incidentReporterName')?.value.trim();
  const brgy = document.getElementById('incidentBrgy').value;
  const desc = document.getElementById('incidentDesc').value.trim();
  const type = document.getElementById('incidentType').value;
  const assignedAdmin = document.getElementById('incidentAdmin')?.value;

  if (isGuest && !reporterName) return showToast('⚠️ Pakilagay ang iyong pangalan.');
  if (!brgy || !desc) return showToast('⚠️ Piliin ang Barangay at maglagay ng detalye.');

  const report = {
    id: Date.now(),
    reporter: isGuest ? reporterName : currentUser.name,
    type: type,
    brgy: brgy,
    desc: desc,
    coords: currentCoords,
    image: reportImageData,
    assignedAdmin: assignedAdmin,
    status: 'pending', // New: Add status for admin tracking
    timestamp: new Date().toLocaleString(),
    isoDate: new Date().toISOString()
  };

  const reports = JSON.parse(localStorage.getItem(REPORTS_KEY) || '[]');
  reports.unshift(report);
  localStorage.setItem(REPORTS_KEY, JSON.stringify(reports));
  addActivity(`New incident report submitted: ${type} at Brgy. ${brgy}`);

  showToast('📤 Submitting report...');
  setTimeout(() => {
    closeReportModal();
    showToast('✅ Report sent to CDRRMO. Stay safe!');
  }, 1200);
}

// ── Admin: Mark Report as Done ─────────────────────────
function markReportAsDone(reportId) {
  let reports = JSON.parse(localStorage.getItem(REPORTS_KEY) || '[]');
  const reportIndex = reports.findIndex(r => r.id == reportId);

  if (reportIndex > -1) {
    reports[reportIndex].status = 'done';
    reports[reportIndex].resolvedAt = new Date().toLocaleString();
    reports[reportIndex].resolvedIsoDate = new Date().toISOString();
    localStorage.setItem(REPORTS_KEY, JSON.stringify(reports));
    addActivity(`Report #${reportId} (${reports[reportIndex].type}) marked as done`);
    showToast('✅ Report marked as done!');
    updateAdminViews(document.querySelector('.page.active').id.replace('page-', ''));
  } else {
    showToast('⚠️ Report not found.');
  }
}

// ── Admin Dashboard Rendering ──────────────────────────
function renderAdminDashboard() {
  const reports = JSON.parse(localStorage.getItem(REPORTS_KEY) || '[]');
  const logs = JSON.parse(localStorage.getItem(ACTIVITY_KEY) || '[]');

  // Calculate Statistics for the Dashboard
  const stats = {
    total: reports.length,
    pending: reports.filter(r => r.status === 'pending').length,
    resolved: reports.filter(r => r.status === 'done').length,
    fire: reports.filter(r => r.type === 'Fire').length,
    accident: reports.filter(r => r.type === 'Accident').length,
    typhoon: reports.filter(r => r.type === 'Typhoon').length,
    flood: reports.filter(r => r.type === 'Flood').length,
    medical: reports.filter(r => r.type === 'Medical').length,
    earthquake: reports.filter(r => r.type === 'Earthquake').length
  };

  // Update Stats UI
  const updateStat = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  updateStat('stat-total', stats.total);
  updateStat('stat-pending', stats.pending);
  updateStat('stat-resolved', stats.resolved);
  updateStat('stat-fire', stats.fire);
  updateStat('stat-accident', stats.accident);
  updateStat('stat-typhoon', stats.typhoon);
  updateStat('stat-flood', stats.flood);
  updateStat('stat-medical', stats.medical);
  updateStat('stat-earthquake', stats.earthquake);

  // Render Activity Logs
  const logContainer = document.getElementById('adminActivityLogs');
  if (logContainer) {
    logContainer.innerHTML = logs.length ? logs.map(l => `
      <div class="activity-log-item">
        <span class="log-time">${l.timestamp.split(',')[1]}</span>
        <span class="log-msg">${l.msg}</span>
      </div>
    `).join('') : '<div class="empty-msg">No recent activities</div>';
  }

  // Render Recent Reports (Last 3)
  const recentContainer = document.getElementById('adminRecentReports');
  if (recentContainer) {
    const recent = reports.slice(0, 3);
    recentContainer.innerHTML = recent.length ? recent.map(r => `
      <div class="recent-report-card">
        <strong>${r.type}</strong>
        <span>${r.brgy} • ${r.status}</span>
      </div>
    `).join('') : '<div class="empty-msg">No recent reports</div>';
  }
}

function renderPendingReports() {
  const container = document.getElementById('pendingReportsList');
  if (!container) return;
  const filter = document.getElementById('reportCategoryFilter')?.value;
  let reports = JSON.parse(localStorage.getItem(REPORTS_KEY) || '[]').filter(r => r.status === 'pending');
  
  if (filter) reports = reports.filter(r => r.type === filter);

  container.innerHTML = reports.length ? reports.map(r => renderReportHTML(r)).join('') : '<div class="empty-state">No pending reports</div>';
}

function renderResolvedReports() {
  const container = document.getElementById('historyReportsList');
  if (!container) return;
  const reports = JSON.parse(localStorage.getItem(REPORTS_KEY) || '[]').filter(r => r.status === 'done');

  if (!reports.length) {
    container.innerHTML = '<div class="empty-state">No resolved reports found.</div>';
    return;
  }

  // Group by Month
  const grouped = reports.reduce((acc, r) => {
    const date = new Date(r.isoDate || Date.now());
    const month = date.toLocaleString('default', { month: 'long', year: 'numeric' });
    if (!acc[month]) acc[month] = [];
    acc[month].push(r);
    return acc;
  }, {});

  container.innerHTML = Object.keys(grouped).map(month => `
    <div class="history-month-group">
      <div class="month-divider">${month}</div>
      ${grouped[month].map(r => renderReportHTML(r)).join('')}
    </div>
  `).join('');
}

function renderReportHTML(r) {
  const typeClass = r.type ? `type-${r.type.toLowerCase()}` : '';
  return `
    <div class="report-item ${typeClass}">
      <div class="report-item-header">
        <div class="report-badge-group">
          <span class="report-type-label">${r.type}</span>
          <span class="report-id">#${r.id.toString().slice(-6)}</span>
        </div>
        <div style="text-align:right">
          <span class="report-timestamp">${r.timestamp}</span>
          ${r.resolvedAt ? `<div class="resolved-timestamp">Resolved: ${r.resolvedAt}</div>` : ''}
        </div>
      </div>
      <div class="report-flex-container">
        <div class="report-details">
          <p><strong><i class="ti ti-user"></i> Reporter:</strong> ${r.reporter}</p>
          <p><strong><i class="ti ti-map-pin"></i> Location:</strong> Brgy. ${r.brgy}</p>
          ${r.assignedAdmin ? `<p><strong><i class="ti ti-shield-check"></i> Assigned to:</strong> @${r.assignedAdmin}</p>` : ''}
          <p class="report-description">${r.desc}</p>
        </div>
        ${r.image ? `
          <div class="report-img-wrapper">
            <a href="${r.image}" target="_blank">
              <img src="${r.image}" class="report-img-preview" alt="Incident Photo">
            </a>
          </div>` : ''}
      </div>
      <div class="report-item-actions">
        ${r.status === 'pending' ? `<button class="btn-resolve" onclick="markReportAsDone(${r.id})"><i class="ti ti-check"></i> Resolve Incident</button>` : '<span class="status-badge-done"><i class="ti ti-circle-check"></i> RESOLVED</span>'}
      </div>
    </div>
  `;
}

// ── Export to CSV (Excel) ─────────────────────────────
function exportReportsToCSV() {
  const allReports = JSON.parse(localStorage.getItem(REPORTS_KEY) || '[]');
  let reports = allReports.filter(r => r.status === 'done');
  
  const filterMonth = document.getElementById('exportMonthFilter')?.value; // YYYY-MM
  if (filterMonth) {
    const [fYear, fMonth] = filterMonth.split('-');
    reports = reports.filter(r => {
      const dateToFilter = r.resolvedIsoDate || r.isoDate || r.id;
      const d = new Date(dateToFilter);
      return d.getFullYear() === parseInt(fYear) && (d.getMonth() + 1) === parseInt(fMonth);
    });
  }

  if (reports.length === 0) {
    return showToast(filterMonth ? `⚠️ Walang resolved reports para sa ${filterMonth}.` : '⚠️ No resolved reports found to export.');
  }

  // Headers as requested: Standard (No.), Date Resolved, Category, Reporter, Location, Description, Assigned Admin, Status
  const headers = ["Standard", "Date Resolved (MM.DD/YYYY)", "Category", "Reporter", "Barangay", "Description", "Assigned Admin", "Status"];
  const csvRows = [headers.join(",")];

  reports.forEach((r, idx) => {
    const d = new Date(r.resolvedIsoDate || r.isoDate || r.id);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const yyyy = d.getFullYear();
    const formattedDate = `${mm}.${dd}/${yyyy}`;

    const row = [
      idx + 1, // Standard numbering: 1, 2, 3...
      `"${formattedDate}"`,
      `"${r.type}"`,
      `"${r.reporter}"`,
      `"${r.brgy}"`,
      `"${r.desc.replace(/"/g, '""').replace(/\n/g, ' ')}"`, // Escape quotes and remove line breaks
      `"${r.assignedAdmin || 'None'}"`,
      `"${r.status}"`
    ];
    csvRows.push(row.join(","));
  });

  const blob = new Blob([csvRows.join("\n")], { type: 'text/csv;charset=utf-8;' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.setAttribute('href', url);
  const suffix = filterMonth ? `_${filterMonth}` : `_All_Resolved`;
  a.setAttribute('download', `LIGTAS_Resolved_Reports${suffix}.csv`);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  showToast('✅ Downloading CSV file...');
}

// ── Weather & Components ───────────────────────────────
async function fetchWeather(lat, lng) {
  const navWeather = document.getElementById('navWeather');
  if (!navWeather) return;
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current_weather=true`);
    const data = await res.json();
    if (data.current_weather) {
      const { temperature, weathercode } = data.current_weather;
      const weatherMap = { 0: '☀️', 1: '🌤️', 2: '⛅', 3: '☁️', 61: '🌧️', 95: '⛈️' };
      document.getElementById('navWeatherTemp').textContent = `${Math.round(temperature)}°C`;
      document.getElementById('navWeatherIcon').textContent = weatherMap[weathercode] || '🌡️';
      const adminTemp = document.getElementById('adminTemp');
      if (adminTemp) adminTemp.textContent = Math.round(temperature);
      navWeather.style.display = 'flex';
    }
  } catch (e) {}
}

function initSOSFeedback() {
  const sos = document.getElementById('sosBtn');
  if (!sos) return;
  sos.addEventListener('click', (e) => {
    if ('vibrate' in navigator) navigator.vibrate([100, 50, 200]);
    if (!isInCatbalogan) showToast('⚠️ Location unverified — calling 911');
  });
}

function initSafetySlider() {
  const scroll = document.querySelector('.tips-scroll');
  if (!scroll) return;
  if (safetySliderInterval) clearInterval(safetySliderInterval);
  scroll.querySelectorAll('.tip-clone').forEach(el => el.remove());
  const originalCards = Array.from(scroll.querySelectorAll('.tip-card'));
  if (originalCards.length < 2) return;

  const firstClone = originalCards[0].cloneNode(true);
  const lastClone = originalCards[originalCards.length - 1].cloneNode(true);
  firstClone.classList.add('tip-clone');
  lastClone.classList.add('tip-clone');
  scroll.insertBefore(lastClone, originalCards[0]);
  scroll.appendChild(firstClone);

  const getCardWidth = () => scroll.offsetWidth;
  const updateActive = () => {
    const width = getCardWidth();
    scroll.querySelectorAll('.tip-card').forEach((card, i) => {
      const dist = Math.abs(scroll.scrollLeft - (i * width));
      card.classList.toggle('active', dist < width / 2);
    });
  };

  scroll.scrollLeft = getCardWidth();
  updateActive();

  const startAuto = () => {
    safetySliderInterval = setInterval(() => {
      const width = getCardWidth();
      const currentIdx = Math.round(scroll.scrollLeft / width);
      scroll.scrollTo({ left: (currentIdx + 1) * width, behavior: 'smooth' });
    }, 3000);
  };

  scroll.addEventListener('scroll', () => {
    updateActive();
    const width = getCardWidth();
    if (scroll.scrollLeft >= (originalCards.length + 1) * width - 5) {
      scroll.scrollTo({ left: width, behavior: 'auto' });
    } else if (scroll.scrollLeft <= 5) {
      scroll.scrollTo({ left: originalCards.length * width, behavior: 'auto' });
    }
  });
  startAuto();
}


// ── Anya Chat Logic ────────────────────────────────────
function toggleAnya() {
  const chat = document.getElementById('anyaChatWindow');
  chat.classList.toggle('show');
  if (chat.classList.contains('show') && document.getElementById('anyaMessages').children.length === 0) {
    addBotMsg("Hello! I am Anya, your virtual assistant for LIGTAS. Do you have any questions about our emergency services here in Catbalogan City?");
  }
}

function addBotMsg(text) {
  const msgs = document.getElementById('anyaMessages');
  const div = document.createElement('div');
  div.className = 'anya-msg bot';
  div.textContent = text;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
}

function sendUserMsg() {
  const inp = document.getElementById('anyaInput');
  const text = inp.value.trim();
  if (!text) return;

  const msgs = document.getElementById('anyaMessages');
  const div = document.createElement('div');
  div.className = 'anya-msg user';
  div.textContent = text;
  msgs.appendChild(div);
  inp.value = '';
  msgs.scrollTop = msgs.scrollHeight;

  // Anya: LIGTAS-Focused Logic
  setTimeout(() => {
    const lowerText = text.toLowerCase();
    
    if (lowerText.includes('who are you') || lowerText.includes('sino ka') || lowerText.includes('who is anya')) {
      addBotMsg("I am Anya, your virtual emergency guide for LIGTAS. I am here to help you navigate our emergency services, provide safety tips, and assist you in using this platform effectively.");
    }
    else if (lowerText.includes('what is ligtas') || lowerText.includes('about') || lowerText.includes('ano ang ligtas')) {
      addBotMsg("LIGTAS (Local Integrated Geo-Tracking Alert System) is an integrated emergency platform designed for Catbalogan City. Using real-time geo-tracking, it aims to accelerate coordination between citizens and emergency services like the CDRRMO for faster response times.");
    } 
    else if (lowerText.includes('tips') || lowerText.includes('sakuna') || lowerText.includes('safety') || lowerText.includes('hazard')) {
      addBotMsg("Important safety tips: 1. Always prepare an Emergency Go-Bag. 2. Identify the nearest evacuation center in your barangay. 3. Monitor alerts on the LIGTAS app. 4. Stay calm and follow the instructions of local authorities.");
    }
    else if (lowerText.includes('catbalogan') || lowerText.includes('location') || lowerText.includes('why here')) {
      addBotMsg("LIGTAS is currently exclusive to Catbalogan City (10km radius). This ensures that local responders such as the PNP, BFP, and CDRRMO can provide fast and accurate assistance to our residents.");
    }
    else if (lowerText.includes('report') || lowerText.includes('incident') || lowerText.includes('how to use')) {
      addBotMsg("To report an incident, click the 'Report Incident' button. You can attach a photo, and the system will automatically capture your GPS coordinates to inform responders of the exact location.");
    }
    else if (lowerText.includes('sos') || lowerText.includes('911') || lowerText.includes('emergency')) {
      addBotMsg("The SOS button is for critical emergencies. One tap will immediately connect you to a 911 dispatcher. Please ensure your GPS is active to use this feature effectively.");
    }
    else if (lowerText.includes('hotline') || lowerText.includes('number') || lowerText.includes('pnp') || lowerText.includes('police') || lowerText.includes('bfp') || lowerText.includes('fire') || lowerText.includes('bjmp') || lowerText.includes('cdrrmo') || lowerText.includes('red cross') || lowerText.includes('health')) {
      let msg = "Here are the contact numbers you requested for Catbalogan City:";
      if (lowerText.includes('pnp') || lowerText.includes('police')) msg += "\n👮 PNP: 0905-310-7114";
      if (lowerText.includes('bfp') || lowerText.includes('fire')) msg += "\n🔥 BFP: 0995-532-2202";
      if (lowerText.includes('cdrrmo')) msg += "\n🛡️ CDRRMO: 0997-143-6639";
      if (lowerText.includes('red cross')) msg += "\n🚑 Red Cross: 0995-181-8755";
      if (lowerText.includes('health')) msg += "\n🏥 City Health: 0977-235-3700";
      if (lowerText.includes('bjmp')) msg += "\n🏢 BJMP: (Please coordinate via PNP hotline for jail-related inquiries)";
      
      if (msg === "Here are the contact numbers you requested for Catbalogan City:") {
        msg = "You can find all emergency hotlines on the Dashboard. Major ones include PNP (09053107114), BFP (09955322202), and CDRRMO (09971436639).";
      }
      addBotMsg(msg);
    }
    else if (['ligtas', 'help', 'hi', 'hello', 'hey'].some(k => lowerText.includes(k))) {
      addBotMsg("Welcome! I am Anya, your emergency guide. You can ask me about LIGTAS features, disaster preparedness tips, or how to report incidents in Catbalogan.");
    }
    else {
      addBotMsg("I apologize, but my expertise is limited to LIGTAS and emergency response in Catbalogan City. You can ask me about safety tips or how to use the reporting features.");
    }
  }, 1000);
}

function toggleFaq(btn) {
  const item = btn.closest('.faq-item');
  const isOpen = item.classList.contains('open');

  // Close all other FAQ items for a true accordion behavior
  document.querySelectorAll('.faq-item').forEach(el => el.classList.remove('open'));

  // If it wasn't open, open it now
  if (!isOpen) item.classList.add('open');
}

// ── Initialization ─────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  const session = getSession();

  if (session && session.isAdmin) {
    currentUser = session;
    launchApp();
    return;
  }
  
  if (session && session.username === 'guest') {
    currentUser = session;
    isGuest = true;
    launchApp();
    return;
  }

  // Default: Show landing page
  showLandingPage();
});

document.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    const active = document.querySelector('.auth-screen.active');
    if (active?.id === 'loginScreen') handleAdminLogin();
    if (active?.id === 'adminRegisterScreen') handleAdminRegister();
  }
});
