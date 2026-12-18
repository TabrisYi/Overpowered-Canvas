import { describe, expect, it } from "vitest";
import type { MenuButtonSpec } from "../../core/canvas-ui";
import type { CanvasLike, CanvasNodeLike } from "../../internals/types";
import type { ModuleContext } from "../../core/module";
import { formatPainterModule } from "./index";

function setup() {
	const buttons = new Map<string, MenuButtonSpec>();
	const canvas = { readonly: false, selection: new Set(), menu: { render() {} } } as unknown as CanvasLike;
	const ctx = {
		moduleId: "format-painter",
		t: (key: string) => key,
		addMenuButton: (button: MenuButtonSpec) => buttons.set(button.id, button),
		canvases: () => [],
		data: {
			isWritable: () => true,
			node: (item: CanvasNodeLike) => ({
				get: () => item.unknownData["x-opc"] ?? {},
				set: (patch: Record<string, unknown>) => {
					const current = item.unknownData["x-opc"] as Record<string, unknown> | undefined;
					const next = { ...current };
					for (const [key, value] of Object.entries(patch)) {
						if (value === undefined) delete next[key];
						else next[key] = value;
					}
					item.unknownData = { ...item.unknownData, "x-opc": next };
				},
			}),
		},
		history: { transaction: (_canvas: CanvasLike, apply: () => void) => apply() },
	} as unknown as ModuleContext<object>;

	formatPainterModule.enable(ctx);

	const makeNode = (
		extra: Record<string, unknown>,
		color: string,
		options: { filePath?: string; native?: Record<string, unknown>; size?: { width: number; height: number } } = {},
	) => {
		let data: Record<string, unknown> = options.native ?? { background: "4", backgroundStyle: "tinted" };
		const item = {
			canvas,
			nodeEl: { hasClass: () => false },
			unknownData: { "x-opc": extra },
			...(options.filePath ? { filePath: options.filePath } : {}),
			x: 10,
			y: 20,
			width: options.size?.width ?? 160,
			height: options.size?.height ?? 80,
			color,
			getData: () => data,
			setData: (next: Record<string, unknown>) => { data = next; },
			resize: ({ width, height }: { width: number; height: number }) => { item.width = width; item.height = height; },
			setColor: (next: string) => { item.color = next; },
		} as unknown as CanvasNodeLike;
		return item;
	};

	return { buttons, canvas, makeNode };
}

describe("format painter", () => {
	it("copies a node's shape and shape styling to an unshaped node", () => {
		const { buttons, canvas, makeNode } = setup();
		const source = makeNode({
			shape: "ellipse",
			fill: "solid",
			strokeWidth: 5,
			opacity: 0.7,
			rotation: 30,
			border: "dashed",
			styles: { "font-weight": "bold" },
			fontSize: 22,
		}, "5", { size: { width: 300, height: 180 } });
		const target = makeNode({}, "2", {
			filePath: "notes/target.md",
			native: { background: "#123456", backgroundStyle: "cover" },
			size: { width: 100, height: 60 },
		});
		const copy = buttons.get("copy-format")!;
		const paste = buttons.get("paste-format")!;

		const buttonEl = {} as HTMLElement;
		copy.onClick({ canvas, selection: [source], buttonEl });

		expect(paste.isVisible([target], canvas)).toBe(true);
		paste.onClick({ canvas, selection: [target], buttonEl });

		expect(target.unknownData["x-opc"]).toMatchObject({
			shape: "ellipse",
			fill: "solid",
			strokeWidth: 5,
			opacity: 0.7,
			rotation: 30,
			border: "dashed",
			styles: { "font-weight": "bold" },
			fontSize: 22,
		});
		expect(target.color).toBe("5");
		expect(target.getData()).toMatchObject({ background: "4", backgroundStyle: "tinted" });
		expect(target).toMatchObject({ x: 10, y: 20, width: 300, height: 180 });
	});
});
