import { useMediaUpload } from '@gruenerator/shared/media-library';
import { cn } from '@gruenerator/shared/utils';
import { sizedSrc } from '@gruenerator/sites-design';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@gruenerator/ui';
import { useEffect } from 'react';

import { useSiteImagePicker } from '../../media/useSiteImagePicker';

import { ImageMenuItems, type ImageFocusControl } from './ImageMenuItems';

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
  /** Which part of a cropped image stays in view: „Position“ in the image's menu. */
  focus?: ImageFocusControl;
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
  focus,
}: ImageUploadProps) {
  const focusValue = focus?.value ?? { x: 50, y: 50 };
  const pickImage = useSiteImagePicker();
  const { upload, isUploading, progress } = useMediaUpload({
    onSuccess: (result) => {
      onChange(`/api/share/${result.shareToken}/preview`);
    },
  });
  useEffect(() => {
    onUploadStateChange?.(isUploading);
  }, [isUploading, onUploadStateChange]);

  // Upload, media library and Unsplash all live in the one picker.
  const handlePick = () => {
    if (disabled) return;
    pickImage(onChange);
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

  const frame = cn(
    'group relative flex w-full cursor-pointer items-center justify-center overflow-hidden rounded-lg bg-grey-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:bg-grey-900',
    !value &&
      'border-2 border-dashed border-grey-300 hover:border-primary-500 dark:border-grey-700',
    circular && 'rounded-full'
  );
  const frameStyle = aspectRatio ? { aspectRatio: circular ? '1/1' : aspectRatio } : undefined;

  // Empty: a click goes straight to the picker. With a picture: change or remove it.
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
        ) : !value ? (
          <button
            type="button"
            disabled={disabled}
            onClick={handlePick}
            className={frame}
            style={frameStyle}
          >
            <span
              className={cn(
                'p-2 text-center text-[13px] text-grey-600 dark:text-grey-400',
                circular && 'p-2.5 text-xs'
              )}
            >
              {placeholder}
            </span>
          </button>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" disabled={disabled} className={frame} style={frameStyle}>
                <img
                  src={sizedSrc(value, 800, 'webp')}
                  alt=""
                  className={cn('h-full w-full object-cover', circular && 'rounded-full')}
                  style={
                    focus ? { objectPosition: `${focusValue.x}% ${focusValue.y}%` } : undefined
                  }
                />
                <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-[13px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-data-[state=open]:opacity-100">
                  Bild ändern
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center">
              <ImageMenuItems onPick={handlePick} onRemove={handleRemove} focus={focus} />
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
}
