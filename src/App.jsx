import React, { useState, useEffect, useRef, useCallback } from 'react';
import jsQR from 'jsqr';
import { loadRecords, saveRecords, loadArchive, saveArchive, subscribeRecords, subscribeArchive } from './storage.js';

// ---------- Helpers ----------
function nowStrings() {
  const d = new Date();
  const timeStr = d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const dateStr = d.toLocaleDateString('ar-EG');
  return { timeStr, dateStr };
}

function toCSV(records) {
  const rows = [['الاسم', 'الكود', 'وقت الحضور', 'تاريخ الحضور', 'وقت الانصراف', 'تاريخ الانصراف']];
  Object.values(records || {}).forEach(r => {
    rows.push([r.name || '', r.code || '', r.inTime || '', r.inDate || '', r.outTime || '', r.outDate || '']);
  });
  return rows.map(row => row.map(cell => {
    const s = String(cell ?? '');
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(',')).join('\r\n');
}

function dateStamp(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function timeStamp(d) {
  return `${String(d.getHours()).padStart(2, '0')}-${String(d.getMinutes()).padStart(2, '0')}`;
}

function triggerDownload(csvText, filename) {
  const csv = '\uFEFF' + csvText; // BOM so Excel reads Arabic correctly
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function downloadExcel(records) {
  const d = new Date();
  const filename = `attendance-${dateStamp(d)}_${timeStamp(d)}.csv`;
  triggerDownload(toCSV(records), filename);
}

// ---------- Root ----------
export default function App() {
  const [role, setRole] = useState(null); // 'leader' | 'assistant' | null
  const [records, setRecords] = useState({});
  const [archive, setArchive] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [connected, setConnected] = useState(true);
  const [configOk, setConfigOk] = useState(true);
  const unsubRecordsRef = useRef(null);
  const unsubArchiveRef = useRef(null);

  // initial load + config sanity check
  useEffect(() => {
    (async () => {
      try {
        const [r, a] = await Promise.all([loadRecords(), loadArchive()]);
        setRecords(r);
        setArchive(a);
      } catch (err) {
        setConfigOk(false);
      }
      setLoaded(true);
    })();
  }, []);

  // live subscriptions once a role is chosen (true real-time, no polling)
  useEffect(() => {
    if (!role) return;
    try {
      unsubRecordsRef.current = subscribeRecords((r) => {
        setRecords(r);
        setConnected(true);
      });
      unsubArchiveRef.current = subscribeArchive((a) => {
        setArchive(a);
      });
    } catch (err) {
      setConnected(false);
    }
    return () => {
      if (unsubRecordsRef.current) unsubRecordsRef.current();
      if (unsubArchiveRef.current) unsubArchiveRef.current();
    };
  }, [role]);

  // persist whenever records change locally (the live subscription will echo it back to everyone, including us)
  const commit = useCallback(async (updater) => {
    const next = typeof updater === 'function' ? updater(records) : updater;
    setRecords(next); // optimistic local update
    await saveRecords(next);
  }, [records]);

  const addToArchive = useCallback(async (recordsSnapshot) => {
    const d = new Date();
    const entry = {
      id: `${d.getTime()}`,
      label: dateStamp(d),
      timeLabel: timeStamp(d),
      createdAt: d.toISOString(),
      csv: toCSV(recordsSnapshot),
      count: Object.keys(recordsSnapshot).length,
    };
    const next = [entry, ...archive];
    setArchive(next);
    await saveArchive(next);
    return entry;
  }, [archive]);

  const deleteArchiveEntry = useCallback(async (id) => {
    const next = archive.filter(e => e.id !== id);
    setArchive(next);
    await saveArchive(next);
  }, [archive]);

  if (!loaded) {
    return (
      <div style={styles.centerScreen}>
        <div style={styles.loadingText}>جارِ التحميل…</div>
      </div>
    );
  }

  if (!configOk) {
    return (
      <div style={styles.centerScreen}>
        <div style={styles.configErrorCard}>
          <div style={styles.configErrorTitle}>⚠️ إعدادات Firebase مش مكتملة</div>
          <div style={styles.configErrorText}>
            افتح ملف <code>src/firebaseConfig.js</code> وحط بيانات مشروعك من Firebase Console.
            راجع التعليقات في الملف نفسه لخطوات الإعداد.
          </div>
        </div>
      </div>
    );
  }

  if (!role) {
    return <RoleSelect onSelect={setRole} />;
  }

  return (
    <div style={styles.app} dir="rtl">
      <Header role={role} connected={connected} onSwitchRole={() => setRole(null)} />
      {role === 'leader'
        ? <LeaderView records={records} commit={commit} archive={archive} addToArchive={addToArchive} deleteArchiveEntry={deleteArchiveEntry} />
        : <AssistantView records={records} commit={commit} />}
    </div>
  );
}

// ---------- Header ----------
function Header({ role, connected, onSwitchRole }) {
  return (
    <div style={styles.header}>
      <div>
        <div style={styles.headerTitle}>📋 نظام تسجيل الحضور</div>
        <div style={styles.headerSub}>
          {role === 'leader' ? 'وضع القائد — السجلات والإكسل' : 'وضع مساعد القائد — تسجيل الحضور'}
        </div>
      </div>
      <div style={styles.headerRight}>
        <span style={{ ...styles.syncDot, background: connected ? '#2ecc71' : '#d33' }} title={connected ? 'متصل' : 'غير متصل'} />
        <button style={styles.switchBtn} onClick={onSwitchRole}>تغيير الصفة</button>
      </div>
    </div>
  );
}

// ---------- Role select ----------
function RoleSelect({ onSelect }) {
  return (
    <div style={styles.centerScreen} dir="rtl">
      <div style={styles.roleCard}>
        <div style={styles.roleTitle}>📋 نظام تسجيل الحضور</div>
        <div style={styles.roleSubtitle}>اختر صفتك للدخول</div>
        <div style={styles.roleButtons}>
          <button style={styles.roleBtn} onClick={() => onSelect('leader')}>
            <span style={styles.roleIcon}>📊</span>
            <span style={styles.roleLabel}>قائد</span>
            <span style={styles.roleDesc}>عرض وتعديل كل السجلات وتصدير الإكسل</span>
          </button>
          <button style={styles.roleBtn} onClick={() => onSelect('assistant')}>
            <span style={styles.roleIcon}>📷</span>
            <span style={styles.roleLabel}>مساعد قائد</span>
            <span style={styles.roleDesc}>تسجيل الحضور والانصراف يدويًا</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- Shared table ----------
function RecordsTable({ records, onEdit, onDelete, readOnly }) {
  const entries = Object.entries(records || {});
  const present = entries.filter(([, r]) => r.inTime).length;
  const out = entries.filter(([, r]) => r.outTime).length;

  return (
    <div>
      <div style={styles.statsRow}>
        <span style={styles.stat}>الحاضرين: {present}</span>
        <span style={styles.stat}>الانصراف: {out}</span>
      </div>
      {entries.length === 0 ? (
        <div style={styles.empty}>لسه مفيش بيانات.</div>
      ) : (
        <div style={styles.tableWrap}>
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>#</th>
                <th style={styles.th}>الاسم</th>
                <th style={styles.th}>حضور</th>
                <th style={styles.th}>تاريخ</th>
                <th style={styles.th}>انصراف</th>
                <th style={styles.th}>تاريخ</th>
                {!readOnly && <th style={styles.th}>إجراءات</th>}
              </tr>
            </thead>
            <tbody>
              {entries.map(([key, r], i) => (
                <tr key={key}>
                  <td style={styles.td}>{i + 1}</td>
                  <td style={styles.td}>{r.name}</td>
                  <td style={styles.td}>{r.inTime || '-'}</td>
                  <td style={styles.td}>{r.inDate || '-'}</td>
                  <td style={styles.td}>{r.outTime || '-'}</td>
                  <td style={styles.td}>{r.outDate || '-'}</td>
                  {!readOnly && (
                    <td style={styles.td}>
                      <button style={styles.smallBtnSecondary} onClick={() => onEdit(key)}>✏️</button>
                      <button style={styles.smallBtnDanger} onClick={() => onDelete(key)}>🗑️</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ---------- Record form (add/edit) ----------
function RecordForm({ initial, onSave, onCancel }) {
  const [form, setForm] = useState(initial);
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  return (
    <div style={styles.formCard}>
      <div style={styles.formTitle}>{initial._isNew ? 'إضافة سجل' : `تعديل سجل: ${initial.name}`}</div>
      <div style={styles.formGrid}>
        <label style={styles.label}>الاسم
          <input style={styles.input} value={form.name} onChange={set('name')} placeholder="اسم الشخص" />
        </label>
        <label style={styles.label}>الكود (اختياري)
          <input style={styles.input} value={form.code} onChange={set('code')} placeholder="كود خاص به" />
        </label>
        <label style={styles.label}>وقت الحضور
          <input style={styles.input} value={form.inTime} onChange={set('inTime')} placeholder="مثال: 09:00:00 ص" />
        </label>
        <label style={styles.label}>تاريخ الحضور
          <input style={styles.input} value={form.inDate} onChange={set('inDate')} placeholder="مثال: ١٤‏/٦‏/٢٠٢٦" />
        </label>
        <label style={styles.label}>وقت الانصراف
          <input style={styles.input} value={form.outTime} onChange={set('outTime')} placeholder="اختياري" />
        </label>
        <label style={styles.label}>تاريخ الانصراف
          <input style={styles.input} value={form.outDate} onChange={set('outDate')} placeholder="اختياري" />
        </label>
      </div>
      <div style={styles.actionsRow}>
        <button style={styles.btnPrimary} onClick={() => onSave(form)}>حفظ</button>
        <button style={styles.btnSecondary} onClick={onCancel}>إلغاء</button>
      </div>
    </div>
  );
}

// ---------- Leader view ----------
function LeaderView({ records, commit, archive, addToArchive, deleteArchiveEntry }) {
  const [formState, setFormState] = useState(null);
  const [subTab, setSubTab] = useState('today');
  const [openEntryId, setOpenEntryId] = useState(null);

  const openAdd = () => setFormState({ _isNew: true, name: '', code: '', inTime: '', inDate: '', outTime: '', outDate: '' });
  const openEdit = (key) => setFormState({ _isNew: false, key, ...records[key] });
  const closeForm = () => setFormState(null);

  const handleSave = (form) => {
    const name = form.name.trim();
    if (!name) { alert('اكتب الاسم على الأقل'); return; }
    const code = form.code.trim();
    const rec = { name, code: code || '-', inTime: form.inTime.trim(), inDate: form.inDate.trim(), outTime: form.outTime.trim(), outDate: form.outDate.trim() };
    commit(prev => {
      const next = { ...prev };
      if (form._isNew) {
        const key = code || name;
        next[key] = rec;
      } else {
        const newKey = code || name;
        if (newKey !== form.key) delete next[form.key];
        next[newKey] = rec;
      }
      return next;
    });
    closeForm();
  };

  const handleDelete = (key) => {
    if (!confirm(`حذف سجل "${records[key]?.name}"؟`)) return;
    commit(prev => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleClearAll = () => {
    if (!confirm('حذف كل بيانات الحضور؟ لا يمكن التراجع.')) return;
    commit({});
  };

  const handleArchiveAndReset = async () => {
    if (Object.keys(records).length === 0) {
      alert('لا يوجد بيانات لحفظها.');
      return;
    }
    if (!confirm('هيتم حفظ بيانات اليوم في الأرشيف، وبعدها هيتصفّى السجل عشان تبدأ يوم جديد. متأكد؟')) return;
    await addToArchive(records);
    await commit({});
    setSubTab('archive');
  };

  const handleDeleteArchiveEntry = (id, label) => {
    if (!confirm(`حذف أرشيف يوم ${label}؟ لا يمكن التراجع.`)) return;
    deleteArchiveEntry(id);
  };

  return (
    <div style={styles.panel}>
      <div style={styles.subTabRow}>
        <button
          style={subTab === 'today' ? styles.subTabActive : styles.subTab}
          onClick={() => setSubTab('today')}
        >سجل اليوم</button>
        <button
          style={subTab === 'archive' ? styles.subTabActive : styles.subTab}
          onClick={() => setSubTab('archive')}
        >📁 أرشيف الإكسلات ({archive.length})</button>
      </div>

      {subTab === 'today' ? (
        <>
          <div style={styles.actionsRow}>
            <button style={styles.btnPrimary} onClick={handleArchiveAndReset}>💾 حفظ إكسل اليوم في الأرشيف وبدء يوم جديد</button>
            <button style={styles.btnSecondary} onClick={() => downloadExcel(records)}>⬇️ تنزيل نسخة الآن (اختياري)</button>
            <button style={styles.btnSecondary} onClick={openAdd}>➕ إضافة سجل يدويًا</button>
            <button style={styles.btnDanger} onClick={handleClearAll}>🗑️ حذف كل البيانات</button>
          </div>
          {formState && <RecordForm initial={formState} onSave={handleSave} onCancel={closeForm} />}
          <RecordsTable records={records} onEdit={openEdit} onDelete={handleDelete} readOnly={false} />
        </>
      ) : (
        <ArchiveList
          archive={archive}
          openEntryId={openEntryId}
          setOpenEntryId={setOpenEntryId}
          onDelete={handleDeleteArchiveEntry}
        />
      )}
    </div>
  );
}

function csvToRows(csv) {
  const lines = csv.split(/\r\n/).filter(l => l.length > 0);
  return lines.map(line => {
    const cells = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') { inQuotes = false; }
        else { cur += ch; }
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === ',') { cells.push(cur); cur = ''; }
        else cur += ch;
      }
    }
    cells.push(cur);
    return cells;
  });
}

function ArchiveList({ archive, openEntryId, setOpenEntryId, onDelete }) {
  if (archive.length === 0) {
    return <div style={styles.empty}>لسه مفيش إكسلات محفوظة في الأرشيف. أول ما تحفظ سجل يوم، هيظهر هنا.</div>;
  }

  return (
    <div>
      {archive.map(entry => {
        const isOpen = openEntryId === entry.id;
        const rows = isOpen ? csvToRows(entry.csv) : null;
        return (
          <div key={entry.id} style={styles.archiveCard}>
            <div style={styles.archiveCardHeader}>
              <div>
                <div style={styles.archiveCardTitle}>📄 {entry.label}</div>
                <div style={styles.archiveCardMeta}>{entry.count} سجل — الساعة {entry.timeLabel.replace('-', ':')}</div>
              </div>
              <div style={styles.actionsRow}>
                <button style={styles.btnSecondary} onClick={() => setOpenEntryId(isOpen ? null : entry.id)}>
                  {isOpen ? 'إخفاء' : '👁️ عرض'}
                </button>
                <button style={styles.btnSecondary} onClick={() => triggerDownload(entry.csv, `attendance-${entry.label}_${entry.timeLabel}.csv`)}>
                  ⬇️ تنزيل
                </button>
                <button style={styles.smallBtnDanger} onClick={() => onDelete(entry.id, entry.label)}>🗑️ حذف</button>
              </div>
            </div>
            {isOpen && rows && (
              <div style={styles.tableWrap}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      {rows[0].map((h, i) => <th key={i} style={styles.th}>{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(1).map((row, i) => (
                      <tr key={i}>
                        {row.map((cell, j) => <td key={j} style={styles.td}>{cell || '-'}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------- QR Scanner (jsQR, works on iOS + Android + desktop) ----------
function QrScanner({ onResult, active }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const [cameraError, setCameraError] = useState(null);
  const lastValueRef = useRef('');
  const lastTimeRef = useRef(0);

  useEffect(() => {
    if (!active) return;

    let cancelled = false;

    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' }
        });
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.setAttribute('playsinline', 'true'); // required for iOS Safari
          await videoRef.current.play();
        }
        scanLoop();
      } catch (err) {
        setCameraError('تعذر تشغيل الكاميرا. تأكد من إعطاء إذن الوصول للكاميرا من إعدادات المتصفح.');
      }
    }

    function scanLoop() {
      if (cancelled) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'dontInvert',
        });
        if (code && code.data) {
          const value = code.data;
          const now = Date.now();
          if (value !== lastValueRef.current || now - lastTimeRef.current > 3000) {
            lastValueRef.current = value;
            lastTimeRef.current = now;
            onResult(value);
          }
        }
      }
      rafRef.current = requestAnimationFrame(scanLoop);
    }

    start();

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
    };
  }, [active, onResult]);

  if (!active) return null;

  if (cameraError) {
    return <div style={styles.scannerError}>{cameraError}</div>;
  }

  return (
    <div style={styles.scannerWrap}>
      <video ref={videoRef} style={styles.scannerVideo} muted playsInline />
      <canvas ref={canvasRef} style={{ display: 'none' }} />
      <div style={styles.scannerHint}>وجّه الكاميرا نحو كود QR</div>
    </div>
  );
}

// ---------- Assistant view ----------
function AssistantView({ records, commit }) {
  const [mode, setMode] = useState('in');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [status, setStatus] = useState(null);
  const [scanOn, setScanOn] = useState(false);

  const applyRecord = useCallback((trimmedName, rawCode, modeArg) => {
    const key = rawCode.trim() || trimmedName;
    const { timeStr, dateStr } = nowStrings();

    commit(prev => {
      const next = { ...prev };
      const existing = next[key] || { name: trimmedName, code: rawCode.trim() || '-', inTime: '', inDate: '', outTime: '', outDate: '' };

      if (modeArg === 'in') {
        if (existing.inTime) {
          setStatus({ type: 'dup', text: `⚠️ ${trimmedName} — الحضور مسجل بالفعل الساعة ${existing.inTime}` });
          return prev;
        }
        existing.inTime = timeStr;
        existing.inDate = dateStr;
        setStatus({ type: 'ok', text: `✅ تم تسجيل حضور: ${trimmedName}` });
      } else {
        if (!existing.inTime) {
          setStatus({ type: 'err', text: `❌ ${trimmedName} — لازم يتسجل حضوره الأول قبل الانصراف` });
          return prev;
        }
        if (existing.outTime) {
          setStatus({ type: 'dup', text: `⚠️ ${trimmedName} — الانصراف مسجل بالفعل الساعة ${existing.outTime}` });
          return prev;
        }
        existing.outTime = timeStr;
        existing.outDate = dateStr;
        setStatus({ type: 'ok', text: `✅ تم تسجيل انصراف: ${trimmedName}` });
      }
      next[key] = existing;
      return next;
    });
  }, [commit]);

  const handleScanResult = useCallback((value) => {
    let scannedName = value;
    let scannedCode = value;
    if (value.includes('|')) {
      const parts = value.split('|');
      scannedName = parts[0].trim();
      scannedCode = (parts[1] || parts[0]).trim();
    }
    applyRecord(scannedName, scannedCode, mode);
  }, [applyRecord, mode]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) { setStatus({ type: 'err', text: 'اكتب الاسم الأول' }); return; }
    applyRecord(trimmedName, code, mode);
    setName('');
    setCode('');
  };

  return (
    <div style={styles.panel}>
      <div style={styles.modeToggle}>
        <button
          style={mode === 'in' ? styles.modeBtnActive : styles.modeBtn}
          onClick={() => setMode('in')}
        >تسجيل حضور</button>
        <button
          style={mode === 'out' ? styles.modeBtnActiveOut : styles.modeBtn}
          onClick={() => setMode('out')}
        >تسجيل انصراف</button>
      </div>

      <div style={styles.actionsRow}>
        <button
          style={scanOn ? styles.btnDangerSolid : styles.btnPrimary}
          onClick={() => setScanOn(s => !s)}
        >
          {scanOn ? '⏹️ إيقاف الكاميرا' : '📷 تشغيل الكاميرا لعمل Scan'}
        </button>
      </div>

      <QrScanner active={scanOn} onResult={handleScanResult} />

      <form onSubmit={handleSubmit} style={styles.formCard}>
        <div style={styles.formTitle}>أو إدخال يدوي</div>
        <div style={styles.formGrid}>
          <label style={styles.label}>الاسم
            <input style={styles.input} value={name} onChange={e => setName(e.target.value)} placeholder="اكتب الاسم" />
          </label>
          <label style={styles.label}>الكود (اختياري)
            <input style={styles.input} value={code} onChange={e => setCode(e.target.value)} placeholder="لو فيه كود مميز" />
          </label>
        </div>
        <div style={styles.actionsRow}>
          <button type="submit" style={mode === 'in' ? styles.btnPrimary : styles.btnDangerSolid}>
            {mode === 'in' ? '✅ تسجيل حضور' : '🚪 تسجيل انصراف'}
          </button>
        </div>
      </form>

      {status && (
        <div style={{
          ...styles.statusBox,
          ...(status.type === 'ok' ? styles.statusOk : status.type === 'dup' ? styles.statusDup : styles.statusErr)
        }}>{status.text}</div>
      )}

      <RecordsTable records={records} readOnly={true} />
    </div>
  );
}

// ---------- Styles ----------
const styles = {
  app: {
    minHeight: '100vh',
    background: '#f4f5f7',
    fontFamily: '"Segoe UI", Tahoma, sans-serif',
    color: '#1f2430',
  },
  centerScreen: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#f4f5f7',
    fontFamily: '"Segoe UI", Tahoma, sans-serif',
  },
  loadingText: { color: '#666', fontSize: '1rem' },
  configErrorCard: {
    maxWidth: 480, textAlign: 'center', padding: 24, background: '#fff',
    border: '1px solid #f3b7b7', borderRadius: 12,
  },
  configErrorTitle: { fontWeight: 700, color: '#a12626', marginBottom: 10, fontSize: '1.1rem' },
  configErrorText: { color: '#555', fontSize: '.9rem', lineHeight: 1.7 },
  roleCard: {
    maxWidth: 480,
    width: '100%',
    textAlign: 'center',
    padding: '0 20px',
  },
  roleTitle: { fontSize: '1.6rem', fontWeight: 700, marginBottom: 6 },
  roleSubtitle: { color: '#666', marginBottom: 26 },
  roleButtons: { display: 'flex', flexDirection: 'column', gap: 16 },
  roleBtn: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
    background: '#fff', border: '2px solid #ddd', borderRadius: 14,
    padding: '22px 16px', cursor: 'pointer', fontFamily: 'inherit',
  },
  roleIcon: { fontSize: '2.2rem' },
  roleLabel: { fontSize: '1.25rem', fontWeight: 700 },
  roleDesc: { fontSize: '.9rem', color: '#666' },
  header: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    background: '#1f2430', color: '#fff', padding: '14px 20px',
  },
  headerTitle: { fontSize: '1.1rem', fontWeight: 700 },
  headerSub: { fontSize: '.8rem', color: '#b8bdc9', marginTop: 2 },
  headerRight: { display: 'flex', alignItems: 'center', gap: 12 },
  syncDot: { width: 10, height: 10, borderRadius: '50%', display: 'inline-block' },
  switchBtn: {
    background: 'transparent', border: '1px solid #565d6e', color: '#fff',
    borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: '.8rem',
  },
  panel: { maxWidth: 900, margin: '20px auto', padding: '0 16px' },
  actionsRow: { display: 'flex', gap: 10, flexWrap: 'wrap', margin: '14px 0' },
  btnPrimary: {
    background: '#2563eb', color: '#fff', border: 'none', borderRadius: 8,
    padding: '10px 18px', cursor: 'pointer', fontSize: '.95rem', fontWeight: 600,
  },
  btnSecondary: {
    background: '#fff', color: '#1f2430', border: '1px solid #ccc', borderRadius: 8,
    padding: '10px 18px', cursor: 'pointer', fontSize: '.95rem',
  },
  btnDanger: {
    background: '#fff', color: '#d33', border: '1px solid #d33', borderRadius: 8,
    padding: '10px 18px', cursor: 'pointer', fontSize: '.95rem',
  },
  btnDangerSolid: {
    background: '#d33', color: '#fff', border: 'none', borderRadius: 8,
    padding: '10px 18px', cursor: 'pointer', fontSize: '.95rem', fontWeight: 600,
  },
  smallBtnSecondary: {
    background: '#fff', border: '1px solid #ccc', borderRadius: 6,
    padding: '4px 8px', cursor: 'pointer', marginInlineStart: 4,
  },
  smallBtnDanger: {
    background: '#fff', border: '1px solid #d33', color: '#d33', borderRadius: 6,
    padding: '4px 8px', cursor: 'pointer', marginInlineStart: 4,
  },
  formCard: {
    background: '#fff', border: '1px solid #e2e4ea', borderRadius: 12,
    padding: 18, margin: '14px 0',
  },
  formTitle: { fontWeight: 700, marginBottom: 12 },
  formGrid: {
    display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12,
  },
  label: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: '.85rem', color: '#444' },
  input: {
    border: '1px solid #ccc', borderRadius: 8, padding: '8px 10px', fontSize: '.95rem', fontFamily: 'inherit',
  },
  modeToggle: { display: 'flex', gap: 8, margin: '14px 0' },
  modeBtn: {
    flex: 1, padding: '12px', borderRadius: 8, border: '1px solid #ccc',
    background: '#fff', cursor: 'pointer', fontSize: '.95rem',
  },
  modeBtnActive: {
    flex: 1, padding: '12px', borderRadius: 8, border: '1px solid #2563eb',
    background: '#2563eb', color: '#fff', cursor: 'pointer', fontSize: '.95rem', fontWeight: 700,
  },
  modeBtnActiveOut: {
    flex: 1, padding: '12px', borderRadius: 8, border: '1px solid #d33',
    background: '#d33', color: '#fff', cursor: 'pointer', fontSize: '.95rem', fontWeight: 700,
  },
  statusBox: { padding: '12px 14px', borderRadius: 8, margin: '10px 0', fontSize: '.9rem' },
  statusOk: { background: '#e6f7ee', color: '#1c7a4d', border: '1px solid #b6e6cc' },
  statusErr: { background: '#fdecec', color: '#a12626', border: '1px solid #f3b7b7' },
  statusDup: { background: '#fff8e6', color: '#8a6300', border: '1px solid #f0dca0' },
  statsRow: { display: 'flex', gap: 14, margin: '10px 0' },
  stat: { background: '#eef0f4', padding: '6px 12px', borderRadius: 20, fontSize: '.85rem' },
  empty: { color: '#888', textAlign: 'center', padding: '30px 0' },
  tableWrap: { overflowX: 'auto', background: '#fff', borderRadius: 10, border: '1px solid #e2e4ea' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: '.9rem' },
  th: { textAlign: 'right', padding: '10px 12px', borderBottom: '2px solid #e2e4ea', background: '#f8f9fb' },
  td: { padding: '9px 12px', borderBottom: '1px solid #eee' },
  scannerWrap: {
    position: 'relative', borderRadius: 12, overflow: 'hidden', margin: '10px 0',
    background: '#000', maxWidth: 480,
  },
  scannerVideo: { width: '100%', display: 'block' },
  scannerHint: {
    position: 'absolute', bottom: 10, left: 0, right: 0, textAlign: 'center',
    color: '#fff', fontSize: '.85rem', textShadow: '0 1px 3px rgba(0,0,0,.8)',
  },
  scannerError: {
    background: '#fdecec', color: '#a12626', border: '1px solid #f3b7b7',
    borderRadius: 8, padding: '12px 14px', margin: '10px 0', fontSize: '.9rem',
  },
  subTabRow: { display: 'flex', gap: 8, margin: '14px 0 4px' },
  subTab: {
    padding: '9px 16px', borderRadius: 8, border: '1px solid #ccc',
    background: '#fff', cursor: 'pointer', fontSize: '.9rem',
  },
  subTabActive: {
    padding: '9px 16px', borderRadius: 8, border: '1px solid #2563eb',
    background: '#2563eb', color: '#fff', cursor: 'pointer', fontSize: '.9rem', fontWeight: 700,
  },
  archiveCard: {
    background: '#fff', border: '1px solid #e2e4ea', borderRadius: 10,
    padding: 14, margin: '10px 0',
  },
  archiveCardHeader: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10,
  },
  archiveCardTitle: { fontWeight: 700, fontSize: '1rem' },
  archiveCardMeta: { fontSize: '.8rem', color: '#888', marginTop: 2 },
};
