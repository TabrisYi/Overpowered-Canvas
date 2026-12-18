import { Notice } from "obsidian";
import { isEdge, isNode } from "../../core/canvas-ui";
import { defineModule } from "../../core/module";
import type { OpcEdge, OpcNode } from "../../data/schema";
import type { CanvasItemLike } from "../../internals/types";
import { hasFormattableText, mutate, nodeType } from "../shared";

const CARD_FIELDS = ["shape", "border", "styles"] as const satisfies readonly (keyof OpcNode)[];
const TEXT_FIELDS = ["align", "valign", "fontSize", "font", "dir"] as const satisfies readonly (keyof OpcNode)[];
const SHAPE_FIELDS = ["fill", "strokeWidth", "opacity", "rotation"] as const satisfies readonly (keyof OpcNode)[];
const EDGE_FIELDS = ["path", "arrows", "route", "styles"] as const satisfies readonly (keyof OpcEdge)[];
const NODE_BACKGROUND_FIELDS = ["background", "backgroundStyle"] as const;

function pickStyle<T, K extends keyof T>(source: T, keys: readonly K[]): Pick<T, K> {
	const style = {} as Pick<T, K>;
	// ExtraHandle.set removes fields explicitly set to undefined, restoring the source's defaults.
	for (const key of keys) style[key] = source[key];
	return style;
}

export const formatPainterModule = defineModule({
	id: "format-painter",
	name: "formatPainter.name",
	description: "formatPainter.desc",
	group: "interaction",
	defaultEnabled: true,
	defaultSettings: {},

	enable(ctx) {
		const category = (item: CanvasItemLike) => {
			if (isEdge(item)) return "edge";
			if (!isNode(item)) return undefined;
			const extra = ctx.data.node(item).get();
			const kind = extra.kind;
			if (kind === "ink" || kind === "line" || kind === "guide") return undefined;
			if (nodeType(item) === "group") return "group";
			return "node";
		};

		const capture = (item: CanvasItemLike) => {
			const type = category(item);
			if (!type) return null;
			const color = item.color;
			if (isEdge(item)) {
				const style = pickStyle(ctx.data.edge(item).get(), EDGE_FIELDS);
				const from = item.from.end;
				const to = item.to.end;
				return {
					type,
					apply(target: CanvasItemLike) {
						if (!isEdge(target)) return;
						target.from.end = from;
						target.to.end = to;
						if (target.color !== color) target.setColor(color);
						ctx.data.edge(target).set(style);
						target.canvas.markDirty(target);
					},
				};
			}
			const extra = ctx.data.node(item).get();
			const size = { width: item.width, height: item.height };
			const native = pickStyle(item.getData(), NODE_BACKGROUND_FIELDS);
			const style = pickStyle(extra, CARD_FIELDS);
			const text = hasFormattableText(ctx, item) ? pickStyle(extra, TEXT_FIELDS) : undefined;
			const shape = type === "node" ? pickStyle(extra, SHAPE_FIELDS) : undefined;
			return {
				type,
				apply(target: CanvasItemLike) {
					if (!isNode(target)) return;
					const patch = { ...style, ...shape, ...(hasFormattableText(ctx, target) ? text : undefined) };
					const data = { ...target.getData(), ...native };
					target.setData(data);
					if (target.color !== color) target.setColor(color);
					ctx.data.node(target).set(patch);
						target.resize(size);
				},
			};
		};

		let format: ReturnType<typeof capture> = null;

		ctx.addMenuButton({
			id: "copy-format",
			icon: "copy",
			tooltip: () => ctx.t("formatPainter.copy"),
			order: 902,
			readonly: true,
			isVisible: ([item, ...rest]) => !!item && rest.length === 0 && !!category(item),
			onClick: ({ selection }) => {
				const item = selection[0];
				if (!item || selection.length !== 1) return;
				const copy = capture(item);
				if (!copy) return;
				format = copy;
				for (const canvas of ctx.canvases()) {
					if (!canvas.readonly && canvas.selection.size > 0) canvas.menu.render(true);
				}
				new Notice(ctx.t("formatPainter.copied"));
			},
		});

		ctx.addMenuButton({
			id: "paste-format",
			icon: "paintbrush",
			tooltip: () => ctx.t("formatPainter.paste"),
			order: 903,
			isVisible: (selection, canvas) => !!format && ctx.data.isWritable(canvas) && selection.some((item) => category(item) === format?.type),
			onClick: ({ canvas, selection }) => {
				const copy = format;
				if (!copy || !ctx.data.isWritable(canvas)) return;
				const targets = selection.filter((item) => category(item) === copy.type);
				if (targets.length && mutate(ctx, canvas, () => targets.forEach(copy.apply))) {
					new Notice(ctx.t("formatPainter.pasted", { count: targets.length }));
				}
			},
		});
	},
});
