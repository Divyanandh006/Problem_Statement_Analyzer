import React, { useState, useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { useDropzone } from 'react-dropzone'
import { ArrowLeft, FileText, Upload, Image, ChevronDown, ChevronUp, AlertCircle, CheckCircle, X, BrainCircuit } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../contexts/AuthContext'
import { API_BASE } from '../lib/supabase'
import { Spinner } from '../components/ui/Spinner'
import {
  classifyProblemStatementDomain,
  extractProblemStatements,
  rankStatementsForDomain,
  STATEMENT_MODEL_INFO,
  trainProblemStatementModel,
} from '../lib/problemStatementModel'

const SKILLS = ['Frontend', 'Backend', 'AI/ML', 'Hardware', 'Design', 'Blockchain', 'Mobile', 'DevOps']
const DOMAINS = ['Web', 'Mobile', 'AI/ML', 'IoT', 'Blockchain', 'Social Impact', 'Healthcare', 'Agriculture', 'Environment', 'Transportation', 'EdTech', 'Any']
const TIMELINES = ['24h', '36h', '48h', '72h', '1 week']

const TABS = [
  { id: 'text', label: 'Paste Text', icon: FileText },
  { id: 'file', label: 'Upload File', icon: Upload },
  { id: 'image', label: 'Image', icon: Image },
]

function FileDropZone({ accept, onFile, onFiles, uploaded, uploading, label, multiple = false, onRemove }) {
  const onDrop = useCallback((files) => {
    if (multiple) onFiles(files)
    else if (files[0]) onFile(files[0])
  }, [multiple, onFile, onFiles])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept,
    maxSize: 10 * 1024 * 1024,
    multiple,
    maxFiles: multiple ? 10 : 1,
    disabled: uploading,
  })
  const uploadedFiles = Array.isArray(uploaded) ? uploaded : uploaded ? [uploaded] : []

  return (
    <div
      {...getRootProps()}
      className={`relative border-2 border-dashed rounded-card p-10 text-center cursor-pointer
                 transition-all duration-200
                 ${isDragActive ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/5'
                  : uploadedFiles.length ? 'border-[var(--success)] bg-[var(--success)]/5'
                  : 'border-[var(--border)] hover:border-[var(--accent-primary)] hover:bg-[var(--bg-elevated)]'}`}
    >
      <input {...getInputProps()} />
      {uploading ? (
        <div className="flex flex-col items-center gap-3">
          <Spinner size="lg" />
          <p className="text-sm text-[var(--text-secondary)]">Extracting text{multiple ? ' from images' : ''}...</p>
        </div>
      ) : uploadedFiles.length ? (
        <div className="flex flex-col items-center gap-3">
          <CheckCircle size={32} className="text-[var(--success)]" />
          <div className="w-full space-y-2">
            {uploadedFiles.map(file => (
              <div key={file.key || file.file_name} className="flex items-center justify-between gap-3 text-left">
                <div className="min-w-0">
                  <p className="font-medium text-[var(--text-primary)] text-sm truncate">{file.file_name}</p>
                  <p className="text-xs text-[var(--text-muted)] mt-1">
                    {file.page_count} page{file.page_count !== 1 ? 's' : ''} · {file.file_type?.toUpperCase()} · Text extracted ✓
                  </p>
                </div>
                {multiple && (
                  <button
                    type="button"
                    aria-label={`Remove ${file.file_name}`}
                    onClick={event => {
                      event.stopPropagation()
                      onRemove(file.key)
                    }}
                    className="p-1 text-[var(--text-muted)] hover:text-[var(--danger)]"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            ))}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {multiple ? 'Add more images or click × to remove one' : 'Drop a different file to replace'}
          </p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3">
          <Upload size={32} className="text-[var(--text-muted)]" />
          <div>
            <p className="font-medium text-[var(--text-primary)] text-sm">{label}</p>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              or click to browse · {multiple ? 'Up to 10 images, 10MB each' : 'Max 10MB'}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

export default function NewSession() {
  const { token } = useAuth()
  const navigate = useNavigate()

  const [activeTab, setActiveTab] = useState('text')
  const [psText, setPsText] = useState('')
  const [uploadedFile, setUploadedFile] = useState(null)
  const [uploadedImages, setUploadedImages] = useState([])
  const [uploading, setUploading] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const [filters, setFilters] = useState({
    team_size: 3,
    skills: [],
    domain: 'Any',
    timeline: '48h',
    novelty: 'balanced',
  })

  const [selectedModel, setSelectedModel] = useState('gemini-2.5-flash-lite')
  const [customSkill, setCustomSkill] = useState('')
  const neuralModel = useMemo(() => trainProblemStatementModel(), [])
  const psContext = useMemo(() => {
    if (activeTab === 'text') return psText.trim()
    if (activeTab === 'file') return uploadedFile?.extracted_text || ''
    if (activeTab === 'image') {
      return uploadedImages
        .map(image => `Problem statements extracted from image "${image.file_name}":\n${image.extracted_text}`)
        .join('\n\n')
    }
    return ''
  }, [activeTab, psText, uploadedFile, uploadedImages])
  const statementTexts = useMemo(() => extractProblemStatements(psContext), [psContext])
  const modelPredictions = useMemo(
    () => statementTexts.map(statement => classifyProblemStatementDomain(statement, neuralModel.network)),
    [statementTexts, neuralModel.network],
  )
  const selectedModelDomain = filters.domain.toLowerCase() === 'edtech'
    ? 'Education'
    : STATEMENT_MODEL_INFO.labels.find(label => label.toLowerCase() === filters.domain.trim().toLowerCase())
  const bestDomainMatch = selectedModelDomain
    ? rankStatementsForDomain(statementTexts, neuralModel.network, selectedModelDomain)
      .find(statement => statement.matchedDomainFeatures.length > 0)
    : null

  const mlSummary = modelPredictions.length
    ? [
      'Supplementary local neural-network domain predictions:',
      ...modelPredictions.map((prediction, index) => {
        const label = prediction.label
          ? `${prediction.label} (${(prediction.confidence * 100).toFixed(1)}% model confidence)`
          : 'No supported domain keywords detected'
        return `- Problem statement ${index + 1}: ${label}`
      }),
      bestDomainMatch
        ? `- Strongest keyword match for the selected ${selectedModelDomain} domain: problem statement ${bestDomainMatch.index + 1}.`
        : '',
      'These are weak, synthetic-data-based domain hints only, not quality scores. Make the final feasibility, impact, innovation, team-fit, and clarity ranking independently.',
    ].filter(Boolean).join('\n')
    : ''

  const handleAddCustomSkill = (e) => {
    if (e) e.preventDefault()
    const trimmed = customSkill.trim().toLowerCase()
    if (trimmed && !filters.skills.includes(trimmed)) {
      setFilters(f => ({ ...f, skills: [...f.skills, trimmed] }))
      setCustomSkill('')
    }
  }

  const handleTimelineChange = (num, unit) => {
    setFilters(f => ({ ...f, timeline: `${num} ${unit}` }))
  }

  const handleFileUpload = async (file, isImage = false, manageUploading = true) => {
    if (manageUploading) setUploading(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const res = await fetch(`${API_BASE}/api/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.detail || 'Upload failed')
      }
      const data = await res.json()
      if (isImage) setUploadedImages(images => [...images, {
        ...data,
        key: `${file.name}-${file.size}-${file.lastModified}`,
      }])
      else setUploadedFile(data)
      toast.success('File uploaded and text extracted!')
      return true
    } catch (err) {
      toast.error(err.message || 'Upload failed')
      return false
    } finally {
      if (manageUploading) setUploading(false)
    }
  }

  const handleImageUpload = async files => {
    if (uploadedImages.length + files.length > 10) {
      toast.error('You can analyze up to 10 images in one session.')
      return
    }
    setUploading(true)
    try {
      for (const file of files) {
        const uploaded = await handleFileUpload(file, true, false)
        if (!uploaded) return
      }
    } finally {
      setUploading(false)
    }
  }

  const isReady = psContext.length > 10

  const handleAnalyze = async () => {
    if (!psContext) return
    setSubmitting(true)
    try {
      const psCount = statementTexts.length || 1

      // Create conversation
      const res = await fetch(`${API_BASE}/api/conversations`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: `PS Analysis — ${new Date().toLocaleDateString()}`,
          model: selectedModel,
          ps_raw_input: psContext,
          ps_input_type: activeTab,
          filters,
          ps_count: psCount,
        }),
      })
      if (!res.ok) throw new Error('Failed to create session')
      const conv = await res.json()
      navigate(`/app/session/${conv.id}`, {
        state: { psContext, filters, model: selectedModel, mlSummary, autoStart: true },
      })
    } catch (err) {
      toast.error(err.message || 'Failed to start session')
      setSubmitting(false)
    }
  }

  const toggleSkill = (skill) => {
    const s = skill.toLowerCase()
    setFilters(f => ({
      ...f,
      skills: f.skills.includes(s) ? f.skills.filter(x => x !== s) : [...f.skills, s],
    }))
  }

  return (
    <div className="min-h-screen bg-[var(--bg-primary)]">
      {/* Topbar */}
      <div className="flex items-center gap-3 px-6 py-4 border-b border-[var(--border)] bg-[var(--bg-surface)]">
        <button onClick={() => navigate('/app')} className="btn-ghost p-1.5">
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-lg font-semibold text-[var(--text-primary)]">New PS Session</h1>
      </div>

      <div className="max-w-2xl mx-auto px-6 py-8 space-y-6">
        {/* Step 1 */}
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-4">
            Step 1 of 2 — Submit Your Problem Statements
          </h2>

          {/* Input tabs */}
          <div className="flex gap-1 p-1 bg-[var(--bg-elevated)] rounded-card mb-4 border border-[var(--border)]">
            {TABS.map(tab => {
              const Icon = tab.icon
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-btn text-sm font-medium
                    transition-all duration-200
                    ${activeTab === tab.id
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm border border-[var(--border)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                >
                  <Icon size={14} />
                  {tab.label}
                </button>
              )
            })}
          </div>

          <AnimatePresence mode="wait">
            {activeTab === 'text' && (
              <motion.div key="text" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <textarea
                  value={psText}
                  onChange={e => setPsText(e.target.value)}
                  placeholder={"Paste your problem statements here...\n\nExample:\n1. Build a smart waste management system...\n2. Develop an AI-powered mental health app...\n3. Create a blockchain-based land registry..."}
                  className="input min-h-[220px] font-mono text-sm resize-none"
                />
                {psText.trim() && (
                  <p className="text-xs text-[var(--text-muted)] mt-1.5">
                    ~{(psText.match(/^\s*(\d+[\.\):]|[-•*])\s/gm) || []).length || 1} problem statement(s) detected
                  </p>
                )}
              </motion.div>
            )}

            {activeTab === 'file' && (
              <motion.div key="file" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <FileDropZone
                  accept={{ 'application/pdf': [], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': [] }}
                  onFile={f => handleFileUpload(f, false)}
                  uploaded={uploadedFile}
                  uploading={uploading}
                  label="Drag & drop PDF or DOCX"
                />
                {uploadedFile?.extracted_text && (
                  <div className="mt-3 p-3 bg-[var(--bg-elevated)] rounded-card border border-[var(--border)]">
                    <p className="text-xs font-medium text-[var(--text-muted)] mb-1">Extracted Preview:</p>
                    <p className="text-xs text-[var(--text-secondary)] line-clamp-4 font-mono">
                      {uploadedFile.extracted_text.slice(0, 400)}...
                    </p>
                  </div>
                )}
              </motion.div>
            )}

            {activeTab === 'image' && (
              <motion.div key="image" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <FileDropZone
                  accept={{ 'image/*': [] }}
                  onFiles={handleImageUpload}
                  uploaded={uploadedImages}
                  uploading={uploading}
                  label="Drag & drop images (PNG, JPG, WebP)"
                  multiple
                  onRemove={key => setUploadedImages(images => images.filter(image => image.key !== key))}
                />
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  Text from every uploaded image is combined so the analysis considers them all together.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {statementTexts.length > 0 && (
          <section className="card">
            <div className="flex items-center gap-2 mb-2">
              <BrainCircuit size={17} className="text-[var(--accent-primary)]" />
              <h2 className="font-semibold text-[var(--text-primary)]">Deep-learning signal for this analysis</h2>
            </div>
            <p className="text-xs text-[var(--text-secondary)] mb-3">
              A local MLP ({STATEMENT_MODEL_INFO.inputFeatures} keyword features → {STATEMENT_MODEL_INFO.hiddenUnits} ReLU neurons → {STATEMENT_MODEL_INFO.outputClasses} domains)
              classifies text from pasted input, PDF, DOCX, or Gemini Vision image extraction. Gemini remains responsible for the complete analysis.
            </p>
            {bestDomainMatch && (
              <p className="text-sm text-[var(--accent-primary)] font-medium mb-3">
                Strongest {selectedModelDomain} keyword match: statement #{bestDomainMatch.index + 1}
              </p>
            )}
            <div className="space-y-2">
              {modelPredictions.slice(0, 8).map((prediction, index) => (
                <div key={index} className="rounded-btn bg-[var(--bg-elevated)] px-3 py-2">
                  <p className="text-xs font-medium text-[var(--text-primary)]">
                    Statement #{index + 1}: {prediction.label || 'No supported domain terms'}
                    {prediction.label && ` · ${(prediction.confidence * 100).toFixed(1)}% model confidence`}
                  </p>
                  <p className="text-xs text-[var(--text-muted)] line-clamp-2 mt-1">
                    {statementTexts[index]}
                  </p>
                </div>
              ))}
              {statementTexts.length > 8 && (
                <p className="text-xs text-[var(--text-muted)]">
                  And {statementTexts.length - 8} more statement(s) classified.
                </p>
              )}
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-3">
              This small model uses synthetic training examples. Its domain probabilities are supporting hints, not quality scores;
              Gemini performs the final feasibility, impact, innovation, team-fit, and clarity ranking.
            </p>
          </section>
        )}

        {/* Step 2 — Filters */}
        <div className="border border-[var(--border)] rounded-card overflow-hidden">
          <button
            onClick={() => setFiltersOpen(o => !o)}
            className="w-full flex items-center justify-between px-5 py-4
                       bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] transition-colors"
          >
            <span className="text-sm font-semibold text-[var(--text-muted)] uppercase tracking-wider">
              Step 2 of 2 — Set Filters (Optional)
            </span>
            {filtersOpen ? <ChevronUp size={16} className="text-[var(--text-muted)]" /> : <ChevronDown size={16} className="text-[var(--text-muted)]" />}
          </button>

          <AnimatePresence>
            {filtersOpen && (
              <motion.div
                initial={{ height: 0 }}
                animate={{ height: 'auto' }}
                exit={{ height: 0 }}
                className="overflow-hidden"
              >
                <div className="px-5 py-5 space-y-5 border-t border-[var(--border)]">
                  {/* Team size */}
                  <div>
                    <label className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-2">Team Size</label>
                    <div className="flex gap-2">
                      {[1,2,3,4,5,6].map(n => (
                        <button key={n}
                          onClick={() => setFilters(f => ({ ...f, team_size: n }))}
                          className={`w-9 h-9 rounded-btn text-sm font-medium border transition-all
                            ${filters.team_size === n ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]' : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border)]'}`}
                        >{n === 6 ? '6+' : n}</button>
                      ))}
                    </div>
                  </div>
                  {/* Skills */}
                  <div>
                    <label className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-2">Team Skills</label>
                    <div className="flex gap-2 flex-wrap">
                      {SKILLS.map(skill => {
                        const sel = filters.skills.includes(skill.toLowerCase())
                        return (
                          <button key={skill}
                            type="button"
                            onClick={() => toggleSkill(skill)}
                            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all
                              ${sel ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]' : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border)]'}`}
                          >{skill}</button>
                        )
                      })}
                      {filters.skills.filter(s => !SKILLS.map(x => x.toLowerCase()).includes(s)).map(skill => (
                        <button key={skill}
                          type="button"
                          onClick={() => toggleSkill(skill)}
                          className="px-3 py-1.5 rounded-full text-xs font-medium border transition-all bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]"
                        >
                          {skill.charAt(0).toUpperCase() + skill.slice(1)} ×
                        </button>
                      ))}
                    </div>
                    {/* Add custom skill input */}
                    <div className="flex gap-2 mt-2 w-full max-w-[320px]">
                      <input
                        type="text"
                        placeholder="Add other skill..."
                        value={customSkill}
                        onChange={e => setCustomSkill(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddCustomSkill(); } }}
                        className="input text-xs py-1.5 px-3 rounded-btn flex-1"
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomSkill}
                        className="btn-primary text-xs py-1.5 px-3"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                  {/* Domain + Timeline */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-2">Domain</label>
                      <input
                        type="text"
                        list="new-session-domain-options"
                        value={filters.domain}
                        onChange={e => setFilters(f => ({ ...f, domain: e.target.value }))}
                        className="input text-sm"
                        placeholder="Select or type domain..."
                      />
                      <datalist id="new-session-domain-options">
                        {DOMAINS.map(d => <option key={d} value={d} />)}
                      </datalist>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-2">Timeline</label>
                      {(() => {
                        const t = filters.timeline || '48 hours'
                        const numMatch = t.match(/^(\d+)/)
                        const timelineNum = numMatch ? numMatch[1] : ''
                        const timelineUnit = t.includes('day') ? 'days' : t.includes('week') ? 'weeks' : t.includes('month') ? 'months' : 'hours'
                        return (
                          <div className="flex gap-2">
                            <input
                              type="number"
                              min="1"
                              value={timelineNum}
                              onChange={e => handleTimelineChange(e.target.value, timelineUnit)}
                              className="input text-sm w-20 flex-shrink-0"
                              placeholder="e.g. 48"
                            />
                            <select
                              value={timelineUnit}
                              onChange={e => handleTimelineChange(timelineNum, e.target.value)}
                              className="input text-sm flex-1"
                            >
                              <option value="hours">Hours (hr)</option>
                              <option value="days">Days</option>
                              <option value="weeks">Weeks</option>
                              <option value="months">Months</option>
                            </select>
                          </div>
                        )
                      })()}
                    </div>
                  </div>
                  {/* Model selector */}
                  <div>
                    <label className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-2">Gemini Model</label>
                    <div className="flex gap-2 flex-wrap">
                      {['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'].map(m => (
                        <button key={m}
                          type="button"
                          onClick={() => setSelectedModel(m)}
                          className={`px-3 py-1.5 rounded-btn text-xs font-medium border transition-all
                            ${selectedModel === m ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]' : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border)]'}`}
                        >{m.replace('gemini-', 'Gemini ').replace('-flash', ' Flash').replace('-lite', ' Lite').replace('-pro', ' Pro').replace('-preview', ' (Preview)')}</button>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Analyze button */}
        <button
          onClick={handleAnalyze}
          disabled={!isReady || submitting}
          id="analyze-btn"
          className="btn-primary w-full py-4 text-base shadow-glow"
        >
          {submitting ? <Spinner size="sm" /> : <span>✦</span>}
          {submitting ? 'Starting analysis...' : 'Analyze My Problem Statements'}
        </button>

        {!isReady && (
          <p className="text-xs text-center text-[var(--text-muted)] flex items-center justify-center gap-1">
            <AlertCircle size={12} /> Add your problem statements above to continue
          </p>
        )}
      </div>
    </div>
  )
}
