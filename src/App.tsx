import { useState } from 'react';
import './index.css';
import MaterialPreview from './tabs/MaterialPreview';
import LabQuizPreview from './tabs/LabQuizPreview';
// Deactivated per Week 6 meeting (re-enable by uncommenting here, in `tabs`, and in renderContent)
// import StudentActivity from './tabs/StudentActivity';
import GradedSubmissions from './tabs/GradedSubmissions';
import Statistics from './tabs/Statistics';
// import AgentCollaboration from './tabs/AgentCollaboration';
import UploadMaterialModal from './components/UploadMaterialModal';
import AgentFileView from './tabs/AgentFileView';
import { AGENT_FILES } from './api/agentFiles';
import type { AgentFileId } from './api/agentFiles';
import ApiKeyModal from './components/ApiKeyModal';
import StudentDetailModal from './components/StudentDetailModal';
import LoginPage from './components/LoginPage';
import { LabProvider } from './state/LabContext';
import { useLab } from './state/labStore';
import { useLlmSettings } from './state/useLlmSettings';
import { clearLlmKey } from './api/llmKey';
import { signOut } from './auth/auth';
import type { SignedInUser } from './auth/auth';
import { formatSize, formatWhen, isConfigured } from './api/curriculum';
import CoursePicker from './components/CoursePicker';
import LabPicker from './components/LabPicker';
import { useLabId } from './state/useLabId';
import { useCourse } from './state/useCourse';

type Tab = 'tasks' | 'quiz' | 'activity' | 'grades' | 'stats' | 'agents';

const tabs: { id: Tab; label: string }[] = [
  { id: 'tasks', label: 'Lab Tasks' },
  { id: 'quiz', label: 'Lab Quiz' },
  // { id: 'activity', label: 'Student Activity' }, // deactivated
  { id: 'grades', label: 'Student Submissions' },
  { id: 'stats', label: 'Statistics' },
  // { id: 'agents', label: 'AI Overview' }, // deactivated
];

/** Uploaded PDFs for this lab, straight from the agent. */
function MaterialFiles() {
  const { files, busy, deleteFile, setFileSharing } = useLab();
  const [removing, setRemoving] = useState<string | null>(null);

  if (files.length === 0) {
    return <div className="uploaded-file uploaded-file--empty">No material uploaded yet</div>;
  }

  async function remove(fileId: string) {
    setRemoving(fileId);
    try {
      await deleteFile(fileId);
    } finally {
      setRemoving(null);
    }
  }

  return (
    <>
      {files.map(file => (
        <div className="uploaded-file" key={file.file_id}>
          <div className="file-name" title={file.filename}>{file.filename}</div>
          <div className="file-meta">
            {formatWhen(file.uploaded_at)} · {formatSize(file.size_bytes)}
          </div>
          <label className="file-share" title="Students who open this lab with its key can read a shared file">
            <input
              type="checkbox"
              checked={file.share_with_students === true}
              disabled={busy}
              onChange={e => void setFileSharing(file.file_id, e.target.checked)}
            />
            Shared with students
          </label>
          <button
            className="file-remove"
            onClick={() => void remove(file.file_id)}
            disabled={busy || removing === file.file_id}
            aria-label={`Remove ${file.filename}`}
          >
            {removing === file.file_id ? '…' : '✕'}
          </button>
        </div>
      ))}
    </>
  );
}

function Dashboard({ user, onSignOut }: { user: SignedInUser; onSignOut: () => void }) {
  const { lab, needsCourse } = useLab();
  const course = useCourse();
  const [activeTab, setActiveTab] = useState<Tab>('tasks');
  const [showUploadMaterial, setShowUploadMaterial] = useState(false);
  // Customize Agents swaps the lab tabs for one tab per agent.
  const [customizing, setCustomizing] = useState(false);
  const [agentId, setAgentId] = useState<AgentFileId>('curriculum');
  const agent = AGENT_FILES.find(a => a.id === agentId) ?? AGENT_FILES[0];
  // Never opened on its own: the instructor sees the whole tool before being asked for anything.
  const [showApiKey, setShowApiKey] = useState(false);
  const { apiKey } = useLlmSettings();
  const [selectedStudent, setSelectedStudent] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  function renderContent() {
    switch (activeTab) {
      case 'tasks': return <MaterialPreview />;
      case 'quiz': return <LabQuizPreview />;
      // case 'activity': return <StudentActivity onSelectStudent={setSelectedStudent} />;
      case 'grades': return <GradedSubmissions onSelectStudent={setSelectedStudent} />;
      case 'stats': return <Statistics />;
      // case 'agents': return <AgentCollaboration />;
    }
  }

  return (
    <>
      <div className="dashboard">
        <header className="header">
          <button className="sidebar-toggle" onClick={() => setSidebarOpen(o => !o)} title="Toggle sidebar">
            <span className="sidebar-toggle-bar" />
            <span className="sidebar-toggle-bar" />
            <span className="sidebar-toggle-bar" />
          </button>
          <div className="header-left">
            <h1>AI Ed Innovations</h1>
            <p>
              {lab
                ? `${course.name ?? lab.course_id.toUpperCase()} — ${lab.title}`
                : needsCourse
                  ? 'No course yet — add one in the sidebar when you are ready'
                  : `${course.name ?? course.id.toUpperCase()} — no lab generated yet`}
            </p>
          </div>
          <span className="user-chip" title={user.email}>{user.name}</span>
          <button className="api-key-btn user-signout" onClick={onSignOut}>Sign out</button>
          {/* Placeholder, not hooked up to anything
          <div className="status-pill">● Lab in session</div> */}
        </header>

        {!isConfigured() && (
          <div className="notice config-banner">
            The Curriculum Designer is not connected yet, so lab generation is
            unavailable. (Developers: set <code>VITE_CURRICULUM_URL</code> — see{' '}
            <code>.env.example</code> — and redeploy.)
          </div>
        )}

        <div className="body">
          <aside className={`left-panel${sidebarOpen ? '' : ' left-panel--collapsed'}`}>
            <CoursePicker />
            <LabPicker />

            <div className="panel-section-label">Lab Material</div>

            <MaterialFiles />

            <button className="panel-btn panel-btn-ghost" onClick={() => setShowUploadMaterial(true)}>
              Upload Material
            </button>
            <button
              className={`panel-btn panel-btn-ghost${customizing ? ' panel-btn--set' : ''}`}
              onClick={() => setCustomizing(c => !c)}
              aria-pressed={customizing}
            >
              {customizing ? 'Back to Lab' : 'Customize Agents'}
            </button>
            <button
              className={`panel-btn panel-btn-ghost${apiKey ? ' panel-btn--set' : ''}`}
              onClick={() => setShowApiKey(true)}
              title={apiKey ? 'Your API key is set for this tab' : 'Add your API key to run requests on your own account'}
            >
              {apiKey ? '● API Key Set' : 'Add API Key'}
            </button>
          </aside>

          <main className="main">
            <div className="tab-bar">
              {customizing
                ? AGENT_FILES.map(a => (
                  <button
                    key={a.id}
                    className={`tab-btn${agentId === a.id ? ' active' : ''}`}
                    onClick={() => setAgentId(a.id)}
                  >
                    {a.name}
                  </button>
                ))
                : tabs.map(tab => (
                  <button
                    key={tab.id}
                    className={`tab-btn${activeTab === tab.id ? ' active' : ''}`}
                    onClick={() => setActiveTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
            </div>

            <div className="content-scroll">
              {customizing ? <AgentFileView key={agent.id} agent={agent} /> : renderContent()}
            </div>
          </main>
        </div>
      </div>

      {showUploadMaterial && <UploadMaterialModal onClose={() => setShowUploadMaterial(false)} />}
      {showApiKey && <ApiKeyModal onClose={() => setShowApiKey(false)} />}
      {selectedStudent && (
        <StudentDetailModal
          studentName={selectedStudent}
          onClose={() => setSelectedStudent(null)}
          onViewSubmission={() => { setSelectedStudent(null); setActiveTab('grades'); }}
        />
      )}
    </>
  );
}

export default function App() {
  const [user, setUser] = useState<SignedInUser | null>(null);
  const course = useCourse();
  const labId = useLabId();

  if (!user) {
    return <LoginPage onLogin={setUser} />;
  }

  function handleSignOut() {
    // The key belongs to whoever signed in, so it goes too.
    clearLlmKey();
    void signOut();
    setUser(null);
  }

  return (
    // Keyed by course and lab: choosing another one starts the dashboard over with that lab.
    <LabProvider key={`${course.id} ${labId}`}>
      <Dashboard user={user} onSignOut={handleSignOut} />
    </LabProvider>
  );
}
