import React, { useMemo, useState, useRef } from 'react';
import { 
  ReactFlow, 
  Controls, 
  Background, 
  Handle, 
  Position, 
  MarkerType 
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import dagre from 'dagre';
import { 
  Maximize2, 
  Minimize2, 
  Server,
  Layers
} from 'lucide-react';

const CustomServiceNode = ({ data }) => {
  const { 
    label, 
    service, 
    stats, 
    isSelected, 
    isHovered, 
    isDimmed, 
    isImpacted,
    isLight 
  } = data;
  
  let borderClass = isLight 
    ? 'border-[#E5E1F2] hover:border-[#8C78C0] bg-[#FFFFFF] text-[#40355F] shadow-xs' 
    : 'border-white/[0.08] hover:border-white/[0.2] bg-[#080A0D] text-[#F5F7FA]';
  let statusDot = isLight ? 'bg-[#8C78C0]' : 'bg-[#8C78C0]';

  if (isImpacted) {
    borderClass = isLight 
      ? 'border-[#40355F] bg-[#F2EFF9] text-[#40355F] ring-2 ring-[#8C78C0]/50 shadow-sm' 
      : 'border-[#8C78C0] bg-[#0D1014] text-white ring-2 ring-[#8C78C0]/50';
    statusDot = 'bg-[#40355F] animate-ping';
  }

  if (isSelected) {
    borderClass = isLight 
      ? 'ring-2 ring-[#8C78C0] border-[#40355F] bg-[#F2EFF9] text-[#40355F] shadow-sm' 
      : 'ring-2 ring-[#8C78C0] border-[#8C78C0] bg-[#0D1014] text-white';
  }

  const opacityStyle = isDimmed ? 'opacity-35' : 'opacity-100';
  const liftStyle = isHovered ? '-translate-y-1 shadow-md' : '';

  return (
    <div className={`relative px-4 py-3 rounded-2xl border transition-all duration-200 cursor-pointer min-w-[190px] ${borderClass} ${opacityStyle} ${liftStyle}`}>
      
      {/* Target Handle (Incoming Left) */}
      <Handle 
        type="target" 
        position={Position.Left} 
        className="!w-2.5 !h-2.5 !bg-[#8C78C0] !border-2 !border-[#FFFFFF] !rounded-full -ml-1.5 transition-transform hover:scale-125" 
      />

      {/* Top Meta Row */}
      <div className="flex items-center justify-between space-x-2 mb-1.5">
        <div className="flex items-center space-x-1.5">
          <span className={`w-2 h-2 rounded-full ${statusDot}`}></span>
          <span className="text-[10px] font-bold uppercase tracking-wider truncate max-w-[90px] text-[#8E87A5]">
            {service.technology || 'MICROSERVICE'}
          </span>
        </div>
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded text-[#40355F] bg-[#E5E1F2] border border-[#C9C0E5]">
          deg:{stats.total}
        </span>
      </div>

      {/* Service Name */}
      <div className="font-bold text-xs truncate tracking-tight text-[#40355F]">
        {label}
      </div>

      {/* In / Out degree indicators */}
      <div className="flex items-center justify-between text-[10px] mt-2 pt-1.5 border-t border-[#E5E1F2] text-[#635B7D]">
        <span>in: <strong className="text-[#40355F]">{stats.in}</strong></span>
        <span>out: <strong className="text-[#8C78C0]">{stats.out}</strong></span>
      </div>

      {/* Source Handle (Outgoing Right) */}
      <Handle 
        type="source" 
        position={Position.Right} 
        className="!w-2.5 !h-2.5 !bg-[#8C78C0] !border-2 !border-[#FFFFFF] !rounded-full -mr-1.5 transition-transform hover:scale-125" 
      />
    </div>
  );
};

const DependencyGraph = ({ 
  services = [], 
  dependencies = [], 
  loading = false, 
  impactData = null,
  theme = 'light'
}) => {
  const isLight = theme === 'light';
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hoveredNodeId, setHoveredNodeId] = useState(null);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const graphContainerRef = useRef(null);

  // Compute node degrees
  const nodeStats = useMemo(() => {
    const stats = {};
    services.forEach(s => {
      stats[s.id] = { in: 0, out: 0, total: 0 };
    });

    dependencies.forEach(d => {
      if (stats[d.source_service_id]) {
        stats[d.source_service_id].out += 1;
        stats[d.source_service_id].total += 1;
      }
      if (stats[d.target_service_id]) {
        stats[d.target_service_id].in += 1;
        stats[d.target_service_id].total += 1;
      }
    });

    return stats;
  }, [services, dependencies]);

  // Set of connected node IDs for current selection/hover
  const activeFocusId = selectedNodeId || hoveredNodeId;
  const connectedNodeIds = useMemo(() => {
    if (!activeFocusId) return new Set();
    const set = new Set([activeFocusId]);
    dependencies.forEach(d => {
      if (d.source_service_id.toString() === activeFocusId) {
        set.add(d.target_service_id.toString());
      }
      if (d.target_service_id.toString() === activeFocusId) {
        set.add(d.source_service_id.toString());
      }
    });
    return set;
  }, [activeFocusId, dependencies]);

  // Nodes for React Flow
  const initialNodes = useMemo(() => {
    return services.map(s => {
      const sId = s.id.toString();
      const stats = nodeStats[s.id] || { in: 0, out: 0, total: 0 };
      
      const isSelected = selectedNodeId === sId;
      const isHovered = hoveredNodeId === sId;
      const isDimmed = activeFocusId ? !connectedNodeIds.has(sId) : false;
      const isImpacted = impactData && (
        impactData.changed_service?.service_id === s.id ||
        impactData.directly_affected_services?.some(d => d.service_id === s.id) ||
        impactData.indirectly_affected_services?.some(d => d.service_id === s.id)
      );

      return {
        id: sId,
        type: 'customServiceNode',
        data: {
          label: s.name,
          service: s,
          stats,
          isSelected,
          isHovered,
          isDimmed,
          isImpacted,
          isLight
        },
        position: { x: 0, y: 0 },
      };
    });
  }, [services, nodeStats, selectedNodeId, hoveredNodeId, activeFocusId, connectedNodeIds, impactData, isLight]);

  // Transform REAL backend dependencies into React Flow edges
  const initialEdges = useMemo(() => {
    return dependencies.map((dep, idx) => {
      const sourceStr = dep.source_service_id.toString();
      const targetStr = dep.target_service_id.toString();
      
      const isConnectedToFocus = activeFocusId && (sourceStr === activeFocusId || targetStr === activeFocusId);
      const isDimmed = activeFocusId && !isConnectedToFocus;

      // Color scheme based on focus and priority
      let edgeColor = isLight ? '#8C78C0' : '#C9C0E5';
      let strokeWidth = 1.75;

      if (isConnectedToFocus) {
        edgeColor = '#40355F';
        strokeWidth = 2.5;
      } else if (isDimmed) {
        edgeColor = isLight ? '#E5E1F2' : '#2A2342';
        strokeWidth = 1;
      }

      return {
        id: `e-${sourceStr}-${targetStr}-${idx}`,
        source: sourceStr,
        target: targetStr,
        label: dep.dependency_type || 'HTTP',
        animated: true,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          width: 15,
          height: 15,
          color: edgeColor,
        },
        style: { 
          stroke: edgeColor, 
          strokeWidth, 
          transition: 'stroke 0.25s ease, stroke-width 0.25s ease' 
        },
        labelStyle: { 
          fill: '#40355F', 
          fontWeight: 700, 
          fontSize: 10, 
          fontFamily: 'Plus Jakarta Sans, sans-serif' 
        },
        labelBgStyle: { 
          fill: '#FFFFFF', 
          fillOpacity: 0.96, 
          stroke: '#E5E1F2', 
          strokeWidth: 1 
        },
        labelBgPadding: [6, 3],
        labelBgBorderRadius: 6,
      };
    });
  }, [dependencies, activeFocusId, isLight]);

  // Dagre Auto-Layout for DAG graph
  const getLayoutedElements = (nodes, edges, direction = 'LR') => {
    const dagreGraph = new dagre.graphlib.Graph();
    dagreGraph.setDefaultEdgeLabel(() => ({}));
    dagreGraph.setGraph({ rankdir: direction, nodesep: 60, ranksep: 160 });

    nodes.forEach((node) => {
      dagreGraph.setNode(node.id, { width: 200, height: 75 });
    });

    edges.forEach((edge) => {
      dagreGraph.setEdge(edge.source, edge.target);
    });

    dagre.layout(dagreGraph);

    nodes.forEach((node) => {
      const nodeWithPosition = dagreGraph.node(node.id);
      node.position = {
        x: nodeWithPosition ? nodeWithPosition.x - 100 : 0,
        y: nodeWithPosition ? nodeWithPosition.y - 37 : 0,
      };
    });

    return { nodes, edges };
  };

  const { nodes: layoutedNodes, edges: layoutedEdges } = useMemo(
    () => getLayoutedElements(initialNodes, initialEdges),
    [initialNodes, initialEdges]
  );

  const nodeTypes = useMemo(() => ({
    customServiceNode: CustomServiceNode
  }), []);

  const handleNodeClick = (_, node) => {
    setSelectedNodeId(prev => prev === node.id ? null : node.id);
  };

  const handleNodeMouseEnter = (_, node) => {
    setHoveredNodeId(node.id);
  };

  const handleNodeMouseLeave = () => {
    setHoveredNodeId(null);
  };

  const handlePaneClick = () => {
    setSelectedNodeId(null);
  };

  const toggleFullscreen = () => {
    if (!graphContainerRef.current) return;
    if (!document.fullscreenElement) {
      graphContainerRef.current.requestFullscreen().catch(err => console.error(err));
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(err => console.error(err));
      setIsFullscreen(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] h-[520px] flex items-center justify-center shadow-sm">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-8 h-8 border-3 border-[#8C78C0] border-t-transparent rounded-full animate-spin"></div>
          <p className="text-xs font-semibold text-[#8E87A5] animate-pulse">Rendering Topology Graph...</p>
        </div>
      </div>
    );
  }

  return (
    <div 
      ref={graphContainerRef}
      className={`relative rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] overflow-hidden transition-all duration-300 shadow-sm ${
        isFullscreen ? 'fixed inset-0 z-50 rounded-none h-screen' : 'h-[540px]'
      }`}
    >
      {/* Blueprint Header Strip */}
      <div className="absolute top-0 inset-x-0 z-10 px-5 py-3.5 backdrop-blur-md bg-[#FFFFFF]/90 border-b border-[#E5E1F2] flex items-center justify-between pointer-events-auto">
        <div className="flex items-center space-x-3">
          <div className="p-1.5 rounded-lg bg-[#E5E1F2] text-[#8C78C0]">
            <Server className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-xs font-bold tracking-tight uppercase text-[#40355F]">
                Topology Blueprint
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-[#F8F8F8] text-[#635B7D] border-[#E5E1F2]">
                {dependencies.length} REAL DEPENDENCY EDGES
              </span>
            </div>
            <p className="text-[11px] text-[#635B7D] hidden sm:block">
              Interactive microservice mesh with real-time dependency propagation and blast radius highlighting.
            </p>
          </div>
        </div>

        {/* Action Controls & Legend */}
        <div className="flex items-center space-x-3 text-xs">
          <div className="hidden lg:flex items-center space-x-3 text-[11px] px-3 py-1 rounded-lg border bg-[#F8F8F8] border-[#E5E1F2] text-[#635B7D]">
            <span className="flex items-center space-x-1.5"><span className="w-2 h-2 rounded-full bg-[#8C78C0]"></span><span>Active Link</span></span>
            <span className="flex items-center space-x-1.5"><span className="w-2 h-2 rounded-full bg-[#40355F]"></span><span>Focus Target</span></span>
          </div>

          <button
            onClick={toggleFullscreen}
            className="p-2 rounded-lg bg-[#F8F8F8] hover:bg-[#F2EFF9] border border-[#E5E1F2] text-[#635B7D] hover:text-[#40355F] transition-all cursor-pointer shadow-2xs"
            title={isFullscreen ? "Exit Fullscreen" : "Fullscreen View"}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* React Flow Canvas */}
      <ReactFlow
        nodes={layoutedNodes}
        edges={layoutedEdges}
        nodeTypes={nodeTypes}
        onNodeClick={handleNodeClick}
        onNodeMouseEnter={handleNodeMouseEnter}
        onNodeMouseLeave={handleNodeMouseLeave}
        onPaneClick={handlePaneClick}
        fitView
        fitViewOptions={{ padding: 0.25 }}
        minZoom={0.2}
        maxZoom={1.8}
        proOptions={{ hideAttribution: true }}
      >
        <Background color="#C9C0E5" gap={20} size={1} />
        <Controls className="!bg-[#FFFFFF] !border !border-[#E5E1F2] !shadow-md !rounded-xl" />
      </ReactFlow>

      {/* Bottom Interactive Status Bar */}
      <div className="absolute bottom-3 left-4 z-10 bg-[#FFFFFF]/95 backdrop-blur-md px-3.5 py-1.5 rounded-xl border border-[#E5E1F2] text-[11px] text-[#635B7D] shadow-xs flex items-center space-x-2">
        <Layers className="w-3.5 h-3.5 text-[#8C78C0]" />
        <span>
          {selectedNodeId 
            ? `Focused on service #${selectedNodeId} (${connectedNodeIds.size - 1} linked components)`
            : `${services.length} services • ${dependencies.length} dependencies mapped`}
        </span>
      </div>
    </div>
  );
};

export default DependencyGraph;
