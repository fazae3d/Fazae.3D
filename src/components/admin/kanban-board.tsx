"use client";

import { useState, useSyncExternalStore } from "react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";

export type KanbanColumn = { key: string; label: string };

export type KanbanBoardProps<T> = {
  columns: KanbanColumn[];
  items: T[];
  getItemId: (item: T) => string;
  getItemColumn: (item: T) => string;
  renderCard: (item: T) => React.ReactNode;
  onMove: (itemId: string, newColumnKey: string) => void;
  /** Para onde este cartão pode ir (padrão: qualquer coluna). Colunas que o cartão não pode receber somem dos botões de mover. */
  canMove?: (item: T, columnKey: string) => boolean;
};

/** Telas a partir de 768 px usam o quadro com colunas lado a lado e arrastar; abaixo disso, abas e botões de mover. */
const DESKTOP_QUERY = "(min-width: 768px)";

function subscribeToScreen(onChange: () => void) {
  const media = window.matchMedia(DESKTOP_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function useIsDesktop() {
  // No servidor e na primeira pintura vale o celular (o caso difícil); logo em seguida o navegador informa o tamanho real.
  return useSyncExternalStore(subscribeToScreen, () => window.matchMedia(DESKTOP_QUERY).matches, () => false);
}

/**
 * Botões de "mover para": um por coluna que o cartão pode receber, com seta para o lado em que a coluna fica. É o jeito de mover no
 * celular (arrastar com o dedo brigava com a rolagem da tela) e também uma alternativa ao arrastar no computador.
 */
function MoveButtons<T>({ item, columns, currentKey, canMove, onMove, big }: { item: T; columns: KanbanColumn[]; currentKey: string; canMove?: (item: T, key: string) => boolean; onMove: (key: string) => void; big: boolean }) {
  const currentIndex = columns.findIndex((c) => c.key === currentKey);
  const targets = columns.filter((c) => c.key !== currentKey && (canMove ? canMove(item, c.key) : true));
  if (targets.length === 0) return null;
  const buttons = (
    <div className="flex flex-wrap gap-2">
      {targets.map((column) => {
        const before = columns.findIndex((c) => c.key === column.key) < currentIndex;
        return (
          <button
            key={column.key}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onMove(column.key);
            }}
            className={`flex-1 basis-[120px] rounded-lg border border-mist px-3 py-2 font-medium text-ink transition-colors hover:border-petrol hover:text-petrol active:bg-petrol/10 ${big ? "min-h-[44px] text-xs" : "min-h-[32px] text-[11px]"}`}
          >
            {before ? "← " : ""}
            {column.label}
            {before ? "" : " →"}
          </button>
        );
      })}
    </div>
  );
  // Celular: sempre à vista, com botões grandes. Computador: recolhido (o jeito principal é arrastar) e abre com um clique.
  return big ? (
    <div className="mt-3 border-t border-mist pt-3">
      <p className="label-caps mb-2 text-[10px] text-graphite">Mover para</p>
      {buttons}
    </div>
  ) : (
    <details className="mt-3 border-t border-mist pt-2" onPointerDown={(e) => e.stopPropagation()}>
      <summary className="label-caps cursor-pointer text-[10px] text-graphite hover:text-petrol">Mover para...</summary>
      <div className="mt-2">{buttons}</div>
    </details>
  );
}

function KanbanCard<T>({ item, id, renderCard }: { item: T; id: string; renderCard: (item: T) => React.ReactNode }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id });

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      className={`cursor-grab border border-mist bg-paper p-3 text-xs text-ink active:cursor-grabbing ${isDragging ? "opacity-30" : ""}`}
    >
      {renderCard(item)}
    </div>
  );
}

function KanbanColumnDroppable({ column, children, count }: { column: KanbanColumn; children: React.ReactNode; count: number }) {
  const { setNodeRef, isOver } = useDroppable({ id: column.key });

  return (
    <div ref={setNodeRef} className={`flex w-72 shrink-0 flex-col gap-3 border border-mist p-3 transition-colors ${isOver ? "bg-mist/30" : "bg-mist/10"}`}>
      <div className="flex items-center justify-between border-b border-mist pb-2">
        <span className="label-caps text-[11px] text-graphite">{column.label}</span>
        <span className="label-caps border border-mist px-1.5 py-0.5 text-[10px] text-graphite">{count}</span>
      </div>
      <div className="flex flex-col gap-2">{children}</div>
    </div>
  );
}

/** Quadro para computador: colunas lado a lado e arrastar. O mouse arrasta ao mover 5 px; no toque é preciso segurar um instante, assim a rolagem normal continua funcionando. */
function DesktopBoard<T>({ columns, items, getItemId, getItemColumn, renderCard, onMove, canMove }: KanbanBoardProps<T>) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );

  const byId = new Map(items.map((item) => [getItemId(item), item]));
  const activeItem = activeId ? byId.get(activeId) : undefined;

  const handleDragStart = (event: DragStartEvent) => setActiveId(String(event.active.id));

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = event;
    if (!over) return;
    const itemId = String(active.id);
    const newColumnKey = String(over.id);
    const item = byId.get(itemId);
    if (!item || getItemColumn(item) === newColumnKey) return;
    if (canMove && !canMove(item, newColumnKey)) return;
    onMove(itemId, newColumnKey);
  };

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="flex gap-4 overflow-x-auto pb-4">
        {columns.map((column) => {
          const columnItems = items.filter((item) => getItemColumn(item) === column.key);
          return (
            <KanbanColumnDroppable key={column.key} column={column} count={columnItems.length}>
              {columnItems.map((item) => (
                <KanbanCard
                  key={getItemId(item)}
                  id={getItemId(item)}
                  item={item}
                  renderCard={(it) => (
                    <>
                      {renderCard(it)}
                      <MoveButtons item={it} columns={columns} currentKey={column.key} canMove={canMove} onMove={(key) => onMove(getItemId(it), key)} big={false} />
                    </>
                  )}
                />
              ))}
            </KanbanColumnDroppable>
          );
        })}
      </div>
      <DragOverlay>
        {activeItem ? <div className="w-72 cursor-grabbing border border-petrol bg-paper p-3 text-xs text-ink shadow-lg">{renderCard(activeItem)}</div> : null}
      </DragOverlay>
    </DndContext>
  );
}

/**
 * Quadro para celular: uma coluna por vez, escolhida nas abas do topo (com a contagem de cada uma), cartões empilhados e rolagem normal
 * da tela. Cada cartão tem botões grandes de "mover para". Depois de mover, um aviso diz para onde o cartão foi e leva até lá.
 */
function MobileBoard<T>({ columns, items, getItemId, getItemColumn, renderCard, onMove, canMove }: KanbanBoardProps<T>) {
  const [active, setActive] = useState(columns[0]?.key ?? "");
  const [moved, setMoved] = useState<{ column: KanbanColumn } | null>(null);

  const current = columns.some((c) => c.key === active) ? active : (columns[0]?.key ?? "");
  const list = items.filter((item) => getItemColumn(item) === current);

  const move = (item: T, key: string) => {
    onMove(getItemId(item), key);
    setMoved({ column: columns.find((c) => c.key === key) as KanbanColumn });
  };

  return (
    <div>
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Colunas">
        {columns.map((column) => {
          const count = items.filter((item) => getItemColumn(item) === column.key).length;
          const selected = column.key === current;
          return (
            <button
              key={column.key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => {
                setActive(column.key);
                setMoved(null);
              }}
              className={`flex min-h-[44px] shrink-0 items-center gap-2 rounded-full border px-4 text-xs font-medium transition-colors ${selected ? "border-ink bg-ink text-paper" : "border-mist text-graphite"}`}
            >
              {column.label}
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${selected ? "bg-paper/20" : "bg-mist"}`}>{count}</span>
            </button>
          );
        })}
      </div>

      {moved ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-petrol/40 bg-petrol/10 px-3 py-2 text-xs">
          <span>
            Movido para <strong>{moved.column.label}</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              setActive(moved.column.key);
              setMoved(null);
            }}
            className="font-medium text-petrol underline"
          >
            Ver lá
          </button>
        </div>
      ) : null}

      {list.length === 0 ? (
        <p className="border border-dashed border-mist px-4 py-10 text-center text-xs text-graphite">Nenhum cartão nesta coluna.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {list.map((item) => (
            <div key={getItemId(item)} className="border border-mist bg-paper p-3 text-xs text-ink">
              {renderCard(item)}
              <MoveButtons item={item} columns={columns} currentKey={current} canMove={canMove} onMove={(key) => move(item, key)} big />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function KanbanBoard<T>(props: KanbanBoardProps<T>) {
  const desktop = useIsDesktop();
  return desktop ? <DesktopBoard {...props} /> : <MobileBoard {...props} />;
}
