import { Parser } from '@dbml/core';
import { MarkerType } from 'reactflow';
import type { Node, Edge } from 'reactflow';

const VALID_SQL_TYPES = new Set([
  'int', 'integer', 'tinyint', 'smallint', 'mediumint', 'bigint', 
  'bit', 'bool', 'boolean',
  'float', 'double', 'double precision', 'decimal', 'dec', 'numeric', 'real',
  'date', 'datetime', 'timestamp', 'time', 'year',
  'char', 'varchar', 'text', 'tinytext', 'mediumtext', 'longtext',
  'binary', 'varbinary', 'blob', 'tinyblob', 'mediumblob', 'longblob',
  'enum', 'set',
  'json', 'jsonb', 'xml', 'uuid', 'bytea', 'serial', 'bigserial', 'money'
]);

export interface DBMLParseError {
  message: string;
  line: number;
  column: number;
}

export interface DBMLParseResult {
  nodes: Node[] | null;
  edges: Edge[] | null;
  errors: DBMLParseError[];
}

export function parseDBMLToFlow(dbml: string): DBMLParseResult {
  if (!dbml.trim()) {
    return { nodes: [], edges: [], errors: [] };
  }

  try {
    const database = Parser.parse(dbml, 'dbml');
    const nodes: Node[] = [];
    const edges: Edge[] = [];
    const errors: DBMLParseError[] = [];

    const tableMap = new Map();
    let currentX = 50;
    let currentY = 50;
    let rowMaxHeight = 0;

    database.schemas[0].tables.forEach((table: any) => {
      // Estimate node height based on number of columns
      const estimatedHeight = 50 + (table.fields.length * 36);
      
      if (currentX > 800) {
        currentX = 50;
        currentY += rowMaxHeight + 50;
        rowMaxHeight = 0;
      }

      const node: Node = {
        id: table.name,
        type: 'table',
        position: { x: currentX, y: currentY },
        data: {
          label: table.name,
          token: table.token,
          columns: table.fields.map((field: any) => {
            const dataTypeName = field.type.type_name || 'unknown';
            const cleanType = dataTypeName.toLowerCase().replace(/(\([^)]+\))|(\[[^\]]+\])/g, '').trim();
            
            if (!VALID_SQL_TYPES.has(cleanType)) {
              errors.push({
                message: `Invalid or unknown data type: '${dataTypeName}'`,
                line: field.token?.start?.line || 1,
                column: field.token?.start?.column || 1
              });
            }

            return {
              name: field.name,
              type: dataTypeName,
              isPrimary: field.pk,
              isUnique: field.unique,
              isNotNull: field.not_null,
              note: field.note,
              isForeignKey: !!database.schemas[0].refs.find(
                (ref: any) => 
                  (ref.endpoints[0].tableName === table.name && ref.endpoints[0].fieldNames.includes(field.name)) ||
                  (ref.endpoints[1].tableName === table.name && ref.endpoints[1].fieldNames.includes(field.name))
              ),
              token: field.token
            };
          })
        }
      };
      
      nodes.push(node);
      tableMap.set(table.name, node);
      
      currentX += 300; // Fixed width spacing
      rowMaxHeight = Math.max(rowMaxHeight, estimatedHeight);
    });

    database.schemas[0].refs.forEach((ref: any) => {
      const source = ref.endpoints[0];
      const target = ref.endpoints[1];
      
      edges.push({
        id: `ref-${Math.random().toString(36).substr(2, 9)}`,
        type: 'smart',
        source: source.tableName,
        target: target.tableName,
        sourceHandle: `${source.fieldNames[0]}-right`,
        targetHandle: `${target.fieldNames[0]}-left`,
        animated: true,
        style: { stroke: '#60a5fa', strokeWidth: 2 },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: '#60a5fa',
        },
      });
    });

    return { nodes, edges, errors };
  } catch (err: any) {
    const errorMsg = err.message || 'Syntax Error';
    const line = err.location?.start?.line || 1;
    const column = err.location?.start?.column || 1;
    return { nodes: null, edges: null, errors: [{ message: errorMsg, line, column }] };
  }
}
