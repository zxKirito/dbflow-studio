import type { EdgeProps } from 'reactflow';
import { getSmoothStepPath, Position, useStore } from 'reactflow';

export default function SmartEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  style = {},
  markerEnd,
}: EdgeProps) {
  const sourceNode = useStore((s) => s.nodeInternals.get(source));
  const targetNode = useStore((s) => s.nodeInternals.get(target));

  if (!sourceNode || !targetNode || !sourceNode.width || !targetNode.width) {
    return null;
  }

  // Calculate coordinates for both sides of both nodes
  const srcRightX = sourceX;
  const srcLeftX = sourceX - sourceNode.width;
  
  const tgtLeftX = targetX;
  const tgtRightX = targetX + targetNode.width;

  // Determine dynamic routing
  let finalSourceX = srcRightX;
  let finalSourcePos = Position.Right;
  
  let finalTargetX = tgtLeftX;
  let finalTargetPos = Position.Left;

  const threshold = 20;

  if (srcLeftX > tgtRightX + threshold) {
    // Source is entirely to the right of Target
    finalSourceX = srcLeftX;
    finalSourcePos = Position.Left;
    finalTargetX = tgtRightX;
    finalTargetPos = Position.Right;
  } else if (tgtLeftX > srcRightX + threshold) {
    // Source is entirely to the left of Target 
    finalSourceX = srcRightX;
    finalSourcePos = Position.Right;
    finalTargetX = tgtLeftX;
    finalTargetPos = Position.Left;
  } else {
    // Overlapping horizontally! (Top-to-Bottom stacked)
    // Route Right-to-Right to create a loop outside the nodes.
    finalSourceX = srcRightX;
    finalSourcePos = Position.Right;
    finalTargetX = tgtRightX;
    finalTargetPos = Position.Right;
  }

  const [edgePath] = getSmoothStepPath({
    sourceX: finalSourceX,
    sourceY,
    sourcePosition: finalSourcePos,
    targetX: finalTargetX,
    targetY,
    targetPosition: finalTargetPos,
    borderRadius: 16,
  });

  return (
    <>
      <path
        id={id}
        style={style}
        className="react-flow__edge-path"
        d={edgePath}
        markerEnd={markerEnd}
      />
      {/* Dynamic Anchor Dots */}
      <circle cx={finalSourceX} cy={sourceY} r={4} className="fill-blue-400 stroke-background stroke-[2px] z-50" />
      <circle cx={finalTargetX} cy={targetY} r={4} className="fill-blue-400 stroke-background stroke-[2px] z-50" />
    </>
  );
}
