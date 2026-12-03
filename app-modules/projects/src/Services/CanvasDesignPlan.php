<?php

namespace Modules\Projects\Services;

use InvalidArgumentException;

class CanvasDesignPlan
{
    public const SHAPES = ['rectangle', 'diamond', 'circle', 'pill', 'cylinder', 'hexagon'];

    public const COLORS = ['neutral', 'blue', 'purple', 'orange', 'red', 'pink', 'green', 'teal'];

    public const HANDLES = ['top', 'right', 'bottom', 'left'];

    public const OPERATIONS = ['add_node', 'move_node', 'resize_node', 'edit_node', 'delete_node', 'add_edge', 'delete_edge'];

    /** @return array{summary: string, operations: list<array<string, mixed>>} */
    public function validate(int $runId, mixed $summary, mixed $operations, array $graph): array
    {
        $this->require(is_string($summary) && trim($summary) !== '' && mb_strlen($summary) <= 1000);
        $this->require(is_array($operations) && array_is_list($operations) && count($operations) <= 60);

        $nodes = array_column($graph['nodes'], null, 'id');
        $edges = array_column($graph['edges'], null, 'id');
        $references = [];
        $plan = [];

        foreach ($operations as $index => $operation) {
            $this->require(is_array($operation));
            $type = $operation['type'] ?? null;
            $reference = $operation['id'] ?? null;
            $this->require(in_array($type, self::OPERATIONS, true) && is_string($reference) && $reference !== '' && strlen($reference) <= 128);

            if ($type === 'add_node' || $type === 'add_edge') {
                $this->require(preg_match('/^new:[A-Za-z0-9_-]{1,48}$/D', $reference) === 1 && ! isset($references[$reference]) && ! isset($nodes[$reference]) && ! isset($edges[$reference]));
                $id = 'ai-'.$runId.'-'.($index + 1);
                $this->require(! isset($nodes[$id]) && ! isset($edges[$id]));
                $references[$reference] = $id;
            } else {
                $id = $references[$reference] ?? $reference;
            }

            $change = match ($type) {
                'add_node' => $this->nodeFields($operation, ['x', 'y', 'width', 'height', 'label', 'shape', 'color']),
                'move_node' => $this->nodeFields($operation, ['x', 'y']),
                'resize_node' => $this->nodeFields($operation, ['width', 'height']),
                'edit_node' => $this->nodeFields($operation, array_keys(array_intersect_key($operation, array_flip(['label', 'shape', 'color'])))),
                'add_edge' => $this->edgeFields($operation, $nodes, $references),
                default => [],
            };
            $this->require(array_diff(array_keys($operation), ['type', 'id', ...array_keys($change)]) === []);

            $table = str_ends_with($type, '_node') ? 'nodes' : 'edges';
            $existing = $table === 'nodes' ? $nodes : $edges;
            $entry = ['type' => $type, 'id' => $id];

            if (str_starts_with($type, 'add_')) {
                $entry['fields'] = $change;
                if ($table === 'nodes') {
                    $nodes[$id] = ['id' => $id, ...$change];
                } else {
                    $edges[$id] = ['id' => $id, ...$change];
                }
            } elseif (str_starts_with($type, 'delete_')) {
                $this->require(isset($existing[$id]));
                $entry['before'] = $existing[$id];
                if ($table === 'nodes') {
                    $incident = array_filter($edges, fn (array $edge): bool => $edge['source'] === $id || $edge['target'] === $id);
                    $entry['incident'] = array_values($incident);
                    $edges = array_diff_key($edges, $incident);
                    unset($nodes[$id]);
                } else {
                    unset($edges[$id]);
                }
            } else {
                $this->require(isset($nodes[$id]));
                $entry['before'] = array_intersect_key($nodes[$id], $change);
                $entry['fields'] = $change;
                $nodes[$id] = array_replace($nodes[$id], $change);
            }

            $plan[] = $entry;
        }

        return ['summary' => trim($summary), 'operations' => $plan];
    }

    /** @param list<string> $keys
     * @return array<string, string|int|float>
     */
    private function nodeFields(array $operation, array $keys): array
    {
        $this->require($keys !== []);
        $fields = [];

        foreach ($keys as $key) {
            $value = $operation[$key] ?? null;
            $valid = match ($key) {
                'x', 'y' => $this->inRange($value, -50000, 50000),
                'width', 'height' => $this->inRange($value, 24, 2000),
                'label' => is_string($value) && mb_strlen($value) <= 255,
                'shape' => in_array($value, self::SHAPES, true),
                'color' => in_array($value, self::COLORS, true),
            };
            $this->require($valid);
            $fields[$key] = $value;
        }

        return $fields;
    }

    /** @return array<string, string> */
    private function edgeFields(array $operation, array $nodes, array $references): array
    {
        $fields = [];
        foreach (['source', 'target'] as $endpoint) {
            $reference = $operation[$endpoint] ?? null;
            $this->require(is_string($reference));
            $id = $references[$reference] ?? $reference;
            $this->require(isset($nodes[$id]));
            $fields[$endpoint] = $id;
        }

        foreach (['sourceHandle', 'targetHandle', 'label'] as $key) {
            if (! array_key_exists($key, $operation)) {
                continue;
            }

            $value = $operation[$key];
            $this->require($key === 'label' ? is_string($value) && mb_strlen($value) <= 255 : in_array($value, self::HANDLES, true));
            $fields[$key] = $value;
        }

        return $fields;
    }

    private function inRange(mixed $value, int $minimum, int $maximum): bool
    {
        return (is_int($value) || is_float($value)) && is_finite($value) && $value >= $minimum && $value <= $maximum;
    }

    private function require(bool $valid): void
    {
        if (! $valid) {
            throw new InvalidArgumentException('The agent returned an invalid canvas plan.');
        }
    }
}
