import vaadIcon from '../../img/vaad-icon.svg';

/**
 * App logo mark (Vaad AI icon). Square SVG, rendered at `size` px with its
 * original proportions (object-contain, no cropping).
 */
export default function BrandIcon({ size = 36, className = '', alt = '' }) {
    return (
        <img
            src={vaadIcon}
            width={size}
            height={size}
            alt={alt}
            aria-hidden={alt ? undefined : true}
            draggable={false}
            className={`shrink-0 object-contain select-none ${className}`}
            style={{ width: size, height: size }}
        />
    );
}
