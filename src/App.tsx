import { useState, useCallback, useEffect } from 'react';
import type { Connection, Edge, Node } from 'reactflow';
import ReactFlow, { Background, Controls, MiniMap, useNodesState, useEdgesState, addEdge, Handle, Position } from 'reactflow';
import 'reactflow/dist/style.css';
import Editor, { useMonaco } from '@monaco-editor/react';
import { Database, Code2, Share2, Play, Layout, Settings, Plus, Save, Download } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

import { parseDBMLToFlow } from './utils/dbml-parser';
import SmartEdge from './components/SmartEdge';

// --- Highlight Helper ---
const emitHighlight = (token: any) => {
  if (token && token.start && token.end) {
    window.dispatchEvent(new CustomEvent('highlight-dbml', {
      detail: {
        startLine: token.start.line,
        startCol: token.start.column,
        endLine: token.end.line,
        endCol: token.end.column
      }
    }));
  }
};

// --- Custom Node Component ---
const TableNode = ({ data }: { data: any }) => {
  return (
    <div className="react-flow__node-table min-w-[220px]">
      <div 
        className="bg-primary/20 px-4 py-2.5 border-b border-white/10 flex items-center justify-between cursor-pointer hover:bg-primary/30 transition-colors"
        onDoubleClick={() => emitHighlight(data.token)}
      >
        <div className="flex items-center gap-2">
          <Database size={14} className="text-primary" />
          <span className="font-bold text-sm tracking-tight">{data.label}</span>
        </div>
      </div>
      <div className="p-2 space-y-1">
        {data.columns.map((col: any, idx: number) => (
          <ColumnRow key={idx} col={col} />
        ))}
      </div>
    </div>
  );
};

// Sub-component for each column to handle individual connection hooks cleanly
const ColumnRow = ({ col }: { col: any }) => {
  return (
    <div 
      className="flex flex-col px-2 py-1.5 relative group hover:bg-white/5 rounded-md transition-colors cursor-pointer"
      onDoubleClick={() => emitHighlight(col.token)}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <span className={`text-[10px] uppercase font-bold w-4 text-center ${col.isPrimary ? 'text-yellow-400' : col.isForeignKey ? 'text-blue-400' : 'text-transparent'}`}>
            {col.isPrimary ? 'PK' : col.isForeignKey ? 'FK' : '-'}
          </span>
          <span className="text-sm font-semibold">{col.name}</span>
        </div>
        <span className="text-xs text-muted-foreground font-mono">{col.type}</span>
      </div>
      
      {/* Constraints Row */}
      {(col.isUnique || col.isNotNull || col.note) && (
        <div className="flex gap-2 pl-8 pr-2 mt-1">
          {col.isUnique && <span className="text-[9px] px-1.5 py-0.5 rounded border border-white/20 text-white/70">UNIQUE</span>}
          {col.isNotNull && <span className="text-[9px] px-1.5 py-0.5 rounded border border-white/20 text-white/70">NOT NULL</span>}
          {col.note && <span className="text-[9px] px-1.5 py-0.5 rounded border border-white/20 text-white/50 italic truncate max-w-[100px]">{col.note}</span>}
        </div>
      )}
      
      {/* Handles for connections */}
      <Handle 
        type="source" 
        position={Position.Right} 
        id={`${col.name}-right`}
        className="!opacity-0"
      />
      <Handle 
        type="target" 
        position={Position.Left} 
        id={`${col.name}-left`}
        className="!opacity-0"
      />
    </div>
  );
};

const nodeTypes = {
  table: TableNode,
};

const edgeTypes = {
  smart: SmartEdge,
};

const initialNodes: Node[] = [];
const initialEdges: Edge[] = [];

const DEFAULT_DBML = `// Welcome to DBFlow Studio
// Define your tables and relationships using DBML here

// Example:
// Table users {
//   id integer [primary key]
//   username varchar
// }
`;

export default function App() {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [dbml, setDbml] = useState('');
  const [isSaved, setIsSaved] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [connString, setConnString] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const monaco = useMonaco();
  const [editorInstance, setEditorInstance] = useState<any>(null);

  // Load from LocalStorage
  useEffect(() => {
    const savedDbml = localStorage.getItem('dbflow-dbml');
    const savedPositions = localStorage.getItem('dbflow-node-positions');
    
    if (savedDbml) {
      setDbml(savedDbml);
    } else {
      setDbml(DEFAULT_DBML);
    }

    if (savedPositions) {
      try {
        const positions = JSON.parse(savedPositions);
        // We'll apply these positions in handleLiveSync
        window.__SAVED_POSITIONS__ = positions;
      } catch (e) {
        console.error('Failed to parse saved positions', e);
      }
    }
  }, []);

  // Auto-save DBML
  useEffect(() => {
    if (dbml && dbml !== DEFAULT_DBML) {
      localStorage.setItem('dbflow-dbml', dbml);
    }
  }, [dbml]);

  // Auto-save Node Positions (Debounced)
  useEffect(() => {
    const timeout = setTimeout(() => {
      const positions = nodes.reduce((acc: any, node: any) => {
        acc[node.id] = node.position;
        return acc;
      }, {});
      if (Object.keys(positions).length > 0) {
        localStorage.setItem('dbflow-node-positions', JSON.stringify(positions));
      }
    }, 1000);
    return () => clearTimeout(timeout);
  }, [nodes]);

  // Focus and select token block on double click
  useEffect(() => {
    const handleHighlight = (e: any) => {
      const { startLine, startCol, endLine, endCol } = e.detail;
      if (editorInstance && monaco) {
        const range = new monaco.Range(startLine, startCol, endLine, endCol + 1);
        editorInstance.setSelection(range);
        editorInstance.revealRangeInCenter(range);
        editorInstance.focus();
      }
    };
    window.addEventListener('highlight-dbml', handleHighlight);
    return () => window.removeEventListener('highlight-dbml', handleHighlight);
  }, [editorInstance, monaco]);

  const onConnect = useCallback(
    (params: Connection | Edge) => setEdges((eds) => addEdge(params, eds)),
    [setEdges]
  );

  const handleLiveSync = useCallback(() => {
    const result = parseDBMLToFlow(dbml);
    
    if (monaco) {
      const markers = result.errors.map((err: any) => ({
        message: err.message,
        severity: monaco.MarkerSeverity.Error,
        startLineNumber: err.line,
        startColumn: err.column,
        endLineNumber: err.line,
        endColumn: err.column + 20, // Approximate end column
      }));
      
      const model = monaco.editor.getModels()[0];
      if (model) {
        monaco.editor.setModelMarkers(model, 'dbml', markers);
      }
    }

    if (result.nodes) {
      setNodes((currentNodes) => {
        // @ts-ignore
        const savedPositions = window.__SAVED_POSITIONS__ || {};
        
        return (result.nodes || []).map((newNode: any) => {
          const existingNode = currentNodes.find(n => n.id === newNode.id);
          if (existingNode) {
            return { ...newNode, position: existingNode.position };
          }
          // If not in current state, check localStorage positions (from initial load)
          if (savedPositions[newNode.id]) {
            return { ...newNode, position: savedPositions[newNode.id] };
          }
          return newNode;
        });
      });
      setEdges(result.edges || []);
      
      // Clear initial saved positions once applied
      // @ts-ignore
      if (window.__SAVED_POSITIONS__) {
         // @ts-ignore
        delete window.__SAVED_POSITIONS__;
      }
    }
  }, [dbml, setNodes, setEdges, monaco]);

  const handleConnectDB = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('http://localhost:5000/api/extract-schema', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connectionString: connString }),
      });
      const data = await response.json();
      if (data.error) throw new Error(data.error);
      setDbml(data.dbml);
      setIsModalOpen(false);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleManualSave = () => {
    localStorage.setItem('dbflow-dbml', dbml);
    const positions = nodes.reduce((acc: any, node: any) => {
      acc[node.id] = node.position;
      return acc;
    }, {});
    localStorage.setItem('dbflow-node-positions', JSON.stringify(positions));
    
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2000);
  };

  const handleDownload = () => {
    const blob = new Blob([dbml], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'database_diagram.dbml';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Effect for auto-sync (optional, but requested "live chart view")
  useEffect(() => {
    const timeout = setTimeout(handleLiveSync, 500);
    return () => clearTimeout(timeout);
  }, [handleLiveSync]);

  return (
    <div className="h-screen w-screen bg-background overflow-hidden flex flex-col font-sans antialiased text-foreground">
      {/* Header */}
      <header className="h-14 border-b border-border glass px-4 flex items-center justify-between z-50">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center shadow-lg shadow-primary/20">
              <Database className="text-primary-foreground" size={18} />
            </div>
            <h1 className="font-bold text-lg tracking-tight">DBFlow <span className="text-primary/50 font-normal">Studio</span></h1>
          </div>
          <div className="h-4 w-px bg-border mx-2" />
          <nav className="flex items-center gap-1">
            <button 
              onClick={() => setIsModalOpen(true)}
              className="px-3 py-1.5 rounded-md text-sm font-medium hover:bg-accent flex items-center gap-2 border border-transparent hover:border-border transition-all">
              <Database size={14} /> Connect Database
            </button>
            <button 
              onClick={handleManualSave}
              className={`px-3 py-1.5 rounded-md text-sm font-medium flex items-center gap-2 border transition-all ${isSaved ? 'bg-green-500/20 border-green-500 text-green-400' : 'hover:bg-accent border-transparent hover:border-border'}`}>
              <Save size={14} className={isSaved ? 'animate-pulse' : ''} /> {isSaved ? 'Saved!' : 'Save'}
            </button>
          </nav>
        </div>
        
        <div className="flex items-center gap-3">
          <button 
            onClick={handleDownload}
            title="Download DBML"
            className="p-2 rounded-md hover:bg-accent border border-transparent hover:border-border transition-all text-muted-foreground hover:text-foreground">
            <Download size={18} />
          </button>
          <button className="p-2 rounded-md hover:bg-accent border border-transparent hover:border-border transition-all text-muted-foreground hover:text-foreground">
            <Share2 size={18} />
          </button>
          <div className="h-4 w-px bg-border mx-1" />
          <button className="px-4 py-1.5 rounded-lg bg-primary text-primary-foreground text-sm font-bold shadow-lg shadow-primary/20 hover:scale-105 transition-transform flex items-center gap-2">
            <Play size={14} fill="currentColor" /> Live Sync
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex overflow-hidden">
        {/* Editor Pane */}
        <motion.div 
          animate={{ width: sidebarOpen ? '35%' : '0%' }}
          className="h-full border-r border-border glass relative flex flex-col overflow-hidden"
        >
          <div className="h-10 px-4 flex items-center justify-between border-b border-border bg-black/20">
            <div className="flex items-center gap-2 text-xs font-bold uppercase text-muted-foreground tracking-widest">
              <Code2 size={14} /> DBML Editor
            </div>
            <button 
              onClick={() => setSidebarOpen(false)}
              className="p-1 hover:bg-accent rounded text-muted-foreground"
            >
              <Layout size={14} />
            </button>
          </div>
          <div className="flex-1">
            <Editor
              height="100%"
              defaultLanguage="sql"
              theme="vs-dark"
              value={dbml}
              onChange={(v) => setDbml(v || '')}
              onMount={(editor) => setEditorInstance(editor)}
              options={{
                minimap: { enabled: false },
                fontSize: 14,
                fontFamily: "'Fira Code', monospace",
                padding: { top: 20 },
                lineNumbers: 'on',
                glyphMargin: false,
                folding: true,
                lineDecorationsWidth: 0,
                lineNumbersMinChars: 3,
                scrollBeyondLastLine: false,
                automaticLayout: true,
              }}
            />
          </div>
        </motion.div>

        {/* Restore Sidebar Button */}
        {!sidebarOpen && (
          <button 
            onClick={() => setSidebarOpen(true)}
            className="absolute left-4 top-20 z-50 p-2 rounded-full glass hover:bg-accent border border-border transition-all shadow-xl"
          >
            <Code2 size={20} />
          </button>
        )}

        {/* Diagram Pane */}
        <div className="flex-1 relative">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            panActivationKeyCode={null}
            fitView
            className="bg-transparent"
          >
            <Background color="#ffffff" gap={20} size={1} />
            <Controls className="!bg-background/80 !border-border !rounded-lg !overflow-hidden !shadow-2xl" />
            <MiniMap 
              className="!bg-background/50 !border-border !rounded-xl !overflow-hidden !glass" 
              maskColor="rgba(0,0,0,0.2)"
              nodeColor="#3b82f6"
            />
          </ReactFlow>

          {/* Controls Overlay */}
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-2 p-1 rounded-2xl glass border border-white/10 shadow-2xl z-50">
            <button className="p-3 rounded-xl hover:bg-white/5 text-muted-foreground hover:text-foreground transition-all">
              <Layout size={20} />
            </button>
            <button className="p-3 rounded-xl hover:bg-white/5 text-muted-foreground hover:text-foreground transition-all">
              <Plus size={20} />
            </button>
            <div className="w-px h-6 bg-white/10 mx-1" />
            <button className="p-3 rounded-xl hover:bg-white/5 text-muted-foreground hover:text-foreground transition-all">
              <Settings size={20} />
            </button>
          </div>
        </div>
      </main>
      
      {/* Background Orbs */}
      <div className="fixed -top-24 -left-24 w-96 h-96 bg-primary/20 rounded-full blur-[128px] pointer-events-none z-0" />
      <div className="fixed -bottom-24 -right-24 w-96 h-96 bg-blue-500/10 rounded-full blur-[128px] pointer-events-none z-0" />

      {/* Connection Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsModalOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="relative w-full max-w-md glass-card rounded-2xl p-6 overflow-hidden"
            >
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                  <Database size={20} />
                </div>
                <div>
                  <h2 className="text-xl font-bold">Connect PostgreSQL</h2>
                  <p className="text-sm text-muted-foreground">Import your schema from a live database</p>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground mb-1.5 block">Connection String</label>
                  <input 
                    type="text" 
                    value={connString}
                    onChange={(e) => setConnString(e.target.value)}
                    placeholder="postgresql://user:pass@localhost:5432/dbname"
                    className="w-full bg-black/20 border border-white/10 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                  />
                  <p className="text-[10px] text-muted-foreground mt-2 italic">
                    Note: Ensure your database allows connections from this environment.
                  </p>
                </div>

                {error && (
                  <motion.div 
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs"
                  >
                    {error}
                  </motion.div>
                )}

                <div className="flex items-center gap-3 pt-2">
                  <button 
                    onClick={() => setIsModalOpen(false)}
                    className="flex-1 px-4 py-2.5 rounded-xl border border-white/10 hover:bg-white/5 text-sm font-medium transition-all"
                  >
                    Cancel
                  </button>
                  <button 
                    onClick={handleConnectDB}
                    disabled={loading || !connString}
                    className="flex-[2] px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-lg shadow-primary/20 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 disabled:scale-100 transition-all flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <div className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                    ) : (
                      <Play size={14} fill="currentColor" />
                    )}
                    {loading ? 'Connecting...' : 'Fetch Schema'}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isSaved && (
          <motion.div 
            initial={{ opacity: 0, y: 20, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.9 }}
            className="toast"
          >
            <Save size={16} /> Work Saved Successfully
          </motion.div>
        )}
      </AnimatePresence>

      {/* Global Interface Types for Window */}
      <script dangerouslySetInnerHTML={{ __html: 'window.__SAVED_POSITIONS__ = null;' }} />
    </div>
  );
}
