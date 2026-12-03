<?php

namespace Modules\Projects\Services;

use Aws\CommandInterface;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use League\Flysystem\FilesystemException;
use League\Flysystem\UnableToReadFile;
use League\Flysystem\UnableToWriteFile;
use Modules\Projects\Models\SpecRun;

class ProjectSpecFiles
{
    public function capture(SpecRun $run, string $input): void
    {
        $this->write($this->sourcePath($run), $input, 'application/json');
    }

    public function source(SpecRun $run): ?string
    {
        return $this->read($this->sourcePath($run));
    }

    public function hasVerifiedArtifact(SpecRun $run): bool
    {
        if ($run->markdown_sha256 === null) {
            return false;
        }

        $markdown = $this->read($run->artifactPath());

        return $markdown !== null && hash('sha256', $markdown) === $run->markdown_sha256;
    }

    public function writeMarkdown(SpecRun $run, string $markdown): void
    {
        $this->write($run->artifactPath(), $markdown, 'text/markdown; charset=UTF-8');
    }

    public function removeSource(SpecRun $run): void
    {
        try {
            $this->disk()->delete($this->sourcePath($run));
        } catch (FilesystemException $exception) {
            Log::notice('Could not remove staged spec input.', ['run' => $run->id, 'exception' => $exception::class]);
        }
    }

    public function read(string $path): ?string
    {
        $disk = $this->disk();
        if (! $disk->fileExists($path)) {
            return null;
        }

        return $disk->get($path) ?? throw UnableToReadFile::fromLocation($path);
    }

    /** @return resource|null */
    public function stream(string $path): mixed
    {
        $disk = $this->disk();
        if (! $disk->fileExists($path)) {
            return null;
        }

        return $disk->readStream($path) ?? throw UnableToReadFile::fromLocation($path);
    }

    private function write(string $path, string $content, string $type): void
    {
        $stored = $this->disk()->put($path, $content, [
            'ContentType' => $type,
            'mup_threshold' => PHP_INT_MAX,
            // R2 uses bucket-level privacy.
            'before_upload' => static function (CommandInterface $command): void {
                unset($command['ACL']);
            },
        ]);

        if (! $stored) {
            throw UnableToWriteFile::atLocation($path);
        }
    }

    private function sourcePath(SpecRun $run): string
    {
        return "spec-inputs/{$run->project_id}/{$run->artifact_id}.json";
    }

    private function disk(): FilesystemAdapter
    {
        return Storage::disk(config('filesystems.spec_disk'));
    }
}
