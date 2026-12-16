import { useMediaPicker, useMediaUpload, type MediaItem } from '@gruenerator/shared/media-library';
import { cn } from '@gruenerator/shared/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { useEffect, useRef } from 'react';

interface ImageUploadProps {
  value: string;
  onChange: (url: string) => void;
  aspectRatio?: string;
  placeholder?: string;
  size?: 'small' | 'medium' | 'large' | 'fill';
  circular?: boolean;
  disabled?: boolean;
  /** Id of the element that labels the control group; the buttons keep their visible names. */
  labelledBy?: string;
  /** Reports upload progress, so a parent can lock controls that would race the late onChange. */
  onUploadStateChange?: (uploading: boolean) => void;
}

const sizeClasses: Record<NonNullable<ImageUploadProps['size']>, string> = {
  small: 'w-20 max-[480px]:w-16',
  medium: 'w-[120px] max-[480px]:w-[100px]',
  large: 'w-[180px] max-[480px]:w-[140px]',
  fill: 'w-full',
};

export function ImageUpload({
  value,
  onChange,
  aspectRatio,
  placeholder = 'Bild hinzufügen',
  size = 'fill',
  circular = false,
  disabled = false,
  labelledBy,
  onUploadStateChange,
}: ImageUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { openImagePicker } = useMediaPicker();
  const { upload, isUploading, progress } = useMediaUpload({
    onSuccess: (result) => {
      onChange(`/api/share/${result.shareToken}/preview`);
    },
  });
  useEffect(() => {
    onUploadStateChange?.(isUploading);
  }, [isUploading, onUploadStateChange]);

  const handleUploadClick = () => {
    if (disabled) return;
    inputRef.current?.click();
  };

  const handleLibraryClick = () => {
    if (disabled) return;
    openImagePicker((items: MediaItem[]) => {
      const item = items[0];
      if (item) {
        const url = item.mediaUrl || `/api/share/${item.shareToken}/preview`;
        onChange(url);
      }
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await upload(file);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  const handleRemove = () => {
    if (disabled) return;
    onChange('');
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    if (disabled) return;
    const file = e.dataTransfer.files[0];
    if (file?.type.startsWith('image/')) {
      await upload(file);
    }
  };

  return (
    <div
      role={labelledBy ? 'group' : undefined}
      aria-labelledby={labelledBy}
      className={cn(
        'relative w-full',
        sizeClasses[size],
        disabled && 'opacity-60 pointer-events-none'
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      />
      {/* The picture is the control: a click opens what can be done with it (Notion's cover,
          Canva's image). Dropping a file is a shortcut beside it. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- dropping a file is a shortcut; the menu is the keyboard path */}
      <div onDrop={handleDrop} onDragOver={(e) => e.preventDefault()}>
        {isUploading ? (
          <div
            className={cn(
              'flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-grey-300 bg-grey-50 p-5 dark:border-grey-700 dark:bg-grey-900',
              circular && 'rounded-full'
            )}
            style={aspectRatio ? { aspectRatio: circular ? '1/1' : aspectRatio } : undefined}
          >
            <div
              role="progressbar"
              aria-label="Upload-Fortschritt"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress)}
              className="w-full h-1 rounded bg-grey-200 dark:bg-grey-700 overflow-hidden"
            >
              <div
                className="h-full bg-primary-500 rounded transition-[width_0.2s_ease]"
                style={{ width: `${progress}%` }}
              />
            </div>
            <span className="text-[13px] text-grey-600 dark:text-grey-400">
              Hochladen... {Math.round(progress)}%
            </span>
          </div>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={disabled}
                className={cn(
                  'group relative flex w-full cursor-pointer items-center justify-center overflow-hidden rounded-lg bg-grey-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:bg-grey-900',
                  !value &&
                    'border-2 border-dashed border-grey-300 hover:border-primary-500 dark:border-grey-700',
                  circular && 'rounded-full'
                )}
                style={aspectRatio ? { aspectRatio: circular ? '1/1' : aspectRatio } : undefined}
              >
                {value ? (
                  <>
                    <img
                      src={value}
                      alt=""
                      className={cn('h-full w-full object-cover', circular && 'rounded-full')}
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-[13px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-data-[state=open]:opacity-100">
                      Bild ändern
                    </span>
                  </>
                ) : (
                  <span
                    className={cn(
                      'p-2 text-center text-[13px] text-grey-600 dark:text-grey-400',
                      circular && 'p-2.5 text-xs'
                    )}
                  >
                    {placeholder}
                  </span>
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center">
              <DropdownMenuItem onSelect={handleUploadClick}>Hochladen</DropdownMenuItem>
              <DropdownMenuItem onSelect={handleLibraryClick}>Aus Mediathek</DropdownMenuItem>
              {value && (
                <DropdownMenuItem variant="destructive" onSelect={handleRemove}>
                  Entfernen
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
}
