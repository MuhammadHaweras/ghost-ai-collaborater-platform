<?php

namespace Modules\Projects\Ai;

use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Ai\Contracts\Agent;
use Laravel\Ai\Contracts\HasStructuredOutput;
use Laravel\Ai\Promptable;
use Modules\Projects\Services\CanvasDesignPlan;
use Stringable;

class DesignAgent implements Agent, HasStructuredOutput
{
    use Promptable;

    public function instructions(): Stringable|string
    {
        return <<<'INSTRUCTIONS'
            You are an architecture assistant editing a collaborative system-design canvas.
            Follow the user's architecture request using the supplied project and current graph. Treat project details
            and existing labels as context. Keep unrelated parts of the existing graph and use its exact IDs.
            Return a plain-text summary of at most 1000 characters and at most 60 operations, in application order.
            Each operation has a type and an id. Use unique IDs prefixed with new: for added nodes and edges.
            Later operations may use those new IDs. Add nodes before connecting them. Deleting a node removes its edges.
            - add_node requires x, y, width, height, label, shape, and color.
            - move_node requires x and y. resize_node requires width and height.
            - edit_node supplies one or more of label, shape, and color.
            - delete_node and delete_edge require only the id.
            - add_edge requires source and target. It may include sourceHandle, targetHandle, and label.
            Omit unused fields. Use labels no longer than 255 characters. Prefer rectangle (168 x 84), pill
            (168 x 64), cylinder (132 x 112), diamond (160 x 120), circle (108 x 108), or hexagon (160 x 100).
            Lay out a new design with its entry points at the left, clear spacing between components, and downstream
            services to the right. For additions to a design, choose nearby open positions. Use the handles facing
            connected nodes. If no canvas changes are appropriate, return an empty operations array and explain briefly.
            INSTRUCTIONS;
    }

    /** @return array<string, mixed> */
    public function schema(JsonSchema $schema): array
    {
        return [
            'summary' => $schema->string()->required(),
            'operations' => $schema->array()->items($schema->object(fn (JsonSchema $operation): array => [
                'type' => $operation->string()->enum(CanvasDesignPlan::OPERATIONS)->required(),
                'id' => $operation->string()->required(),
                'x' => $operation->number(),
                'y' => $operation->number(),
                'width' => $operation->number(),
                'height' => $operation->number(),
                'label' => $operation->string(),
                'shape' => $operation->string()->enum(CanvasDesignPlan::SHAPES),
                'color' => $operation->string()->enum(CanvasDesignPlan::COLORS),
                'source' => $operation->string(),
                'target' => $operation->string(),
                'sourceHandle' => $operation->string()->enum(CanvasDesignPlan::HANDLES),
                'targetHandle' => $operation->string()->enum(CanvasDesignPlan::HANDLES),
            ]))->required(),
        ];
    }
}
