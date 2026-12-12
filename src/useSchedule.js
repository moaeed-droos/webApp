import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { demoSessions, exampleRoomUrl, predefinedRooms, roomUrl } from './calendar.js'
import { cloudConfigured, importSchedule, readSchedule, readScheduleMembership, supabase } from './cloudSchedule.js'

const storageKey = 'mawed-schedule-v2'
const emptySchedule = { rooms: [], sessions: [] }
const refreshIntervalMs = 5 * 60 * 1000

function readStored(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null')
  } catch {
    return null
  }
}

function localSchedule() {
  const stored = readStored(storageKey)
  if (Array.isArray(stored?.sessions) && Array.isArray(stored.rooms)) return stored

  const legacy = readStored('mawed-sessions-v1')
  if (!Array.isArray(legacy)) return null
  const sessions = legacy.map(session => session.demo && !roomUrl(session.link) ? { ...session, link: exampleRoomUrl } : session)
  const savedRooms = sessions.map(session => session.room).filter(Boolean)
  return { sessions, rooms: [...new Set([...Object.values(predefinedRooms), ...savedRooms])] }
}

function loadMessage(error) {
  if (error.code === '42501') return 'تعذّر فتح الجدول العام. تحقّق من صلاحيات القراءة في Supabase.'
  if (error.code === 'PGRST202') return 'أكمل إعداد قاعدة بيانات موعد في Supabase.'
  return 'تعذّر تحميل الجدول المشترك. حاول التحديث مرة أخرى.'
}

function writeMessage(error) {
  if (error.code === '40001') return 'تغيّر الجدول. راجعي حلقات الأسبوع قبل تأكيد النسخ مرة أخرى.'
  if (error.code === 'P0001') return 'يجب أن يكون الجدول المشترك فارغًا لاستيراد البيانات المحلية.'
  if (error.code === '23505') return 'يوجد سجل بهذا الاسم بالفعل.'
  if (error.code === '23503' || error.code === 'PGRST116') return 'تغيّر هذا السجل. حدّث الجدول وحاول مرة أخرى.'
  if (error.code === '42501') return 'هذا الحساب لا يملك صلاحية حفظ التغييرات.'
  return 'تعذّر حفظ التغييرات في الجدول المشترك. حاول مرة أخرى.'
}

export function useSchedule(firstDay, isEditing) {
  const local = localSchedule()
  const schedule = ref(cloudConfigured ? emptySchedule : local ?? {
    rooms: Object.values(predefinedRooms), sessions: demoSessions(firstDay),
  })
  const storageError = ref(false)
  const configurationError = cloudConfigured && !supabase
  const user = ref(null)
  const authReady = ref(false)
  const isMember = ref(false)
  const canEdit = computed(() => !cloudConfigured || Boolean(user.value && isMember.value))
  const authBusy = ref(false)
  const authError = ref('')
  const ready = ref(!cloudConfigured)
  const refreshing = ref(false)
  const saving = ref(false)
  const busy = computed(() => refreshing.value || saving.value)
  const loadError = ref('')
  const writeError = ref('')
  const canImport = computed(() => cloudConfigured && ready.value && canEdit.value && Boolean(local?.rooms.length || local?.sessions.length)
    && !schedule.value.rooms.length && !schedule.value.sessions.length)
  let subscription
  let loadTimer
  let refreshTimer
  let accountVersion = 0

  if (!cloudConfigured) {
    watch(schedule, value => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(value))
        storageError.value = false
      } catch {
        storageError.value = true
      }
    }, { immediate: true })
  }

  function authChanged(_event, session) {
    const account = session?.user ?? null
    if (authReady.value && account?.id === user.value?.id) return
    authReady.value = true
    user.value = account
    isMember.value = false
    accountVersion++
    refreshing.value = false
    loadError.value = ''
    writeError.value = ''
    clearTimeout(loadTimer)
    loadTimer = window.setTimeout(refresh, 0)
  }

  async function refresh() {
    if (!supabase || !authReady.value || refreshing.value) return false
    const version = accountVersion
    refreshing.value = true
    loadError.value = ''

    try {
      const [updated, membership] = await Promise.all([
        readSchedule(),
        user.value ? readScheduleMembership().catch(() => false) : false,
      ])
      if (version !== accountVersion) return false
      schedule.value = updated
      isMember.value = membership
      ready.value = true
      return true
    } catch (error) {
      if (version === accountVersion) {
        loadError.value = loadMessage(error)
        if (error.code === '42501') {
          isMember.value = false
          schedule.value = emptySchedule
          ready.value = false
        }
      }
      return false
    } finally {
      if (version === accountVersion) refreshing.value = false
    }
  }

  function refreshWhenIdle() {
    if (!busy.value && !authBusy.value && !isEditing()) refresh()
  }

  onMounted(() => {
    if (!supabase) return
    subscription = supabase.auth.onAuthStateChange(authChanged).data.subscription
    refreshTimer = window.setInterval(refreshWhenIdle, refreshIntervalMs)
    window.addEventListener('focus', refreshWhenIdle)
  })

  onUnmounted(() => {
    accountVersion++
    subscription?.unsubscribe()
    clearTimeout(loadTimer)
    window.clearInterval(refreshTimer)
    window.removeEventListener('focus', refreshWhenIdle)
  })

  async function authenticate(request, message) {
    if (authBusy.value) return false
    authBusy.value = true
    authError.value = ''
    try {
      const { error } = await request()
      if (error) throw error
      return true
    } catch {
      authError.value = message
      return false
    } finally {
      authBusy.value = false
    }
  }

  function signIn(email, password) {
    return authenticate(() => supabase.auth.signInWithPassword({ email, password }), 'تعذّر تسجيل الدخول. تحقق من بياناتك وحاول مرة أخرى.')
  }

  function signOut() {
    return authenticate(() => supabase.auth.signOut({ scope: 'local' }), 'تعذّر تسجيل الخروج. حاول مرة أخرى.')
  }

  async function applyChange(updateLocal, writeRemote) {
    if (!cloudConfigured) {
      schedule.value = updateLocal(schedule.value)
      return true
    }
    if (!ready.value || busy.value || !canEdit.value) return false

    const version = accountVersion
    saving.value = true
    writeError.value = ''
    try {
      await writeRemote(schedule.value)
      if (version !== accountVersion) return false
      const reloaded = await refresh()
      if (version !== accountVersion) return false
      if (!reloaded) ready.value = false
      return true
    } catch (error) {
      if (version === accountVersion) writeError.value = writeMessage(error)
      return false
    } finally {
      saving.value = false
    }
  }

  function importLocal() {
    return canImport.value && applyChange(null, () => importSchedule(local))
  }

  return {
    schedule, storageError, cloudConfigured, configurationError, user, authBusy, authError,
    ready, canEdit, busy, saving, loadError, writeError, canImport, signIn, signOut, refresh, applyChange, importLocal,
  }
}
