# Waifu2x Automation for 12x18-inch Print Output

This automation tool processes images through upscaling and converts them to 12x18-inch TIFF files optimized for high-quality printing.

## Features

- **Automatic Image Renaming**: Renames all images in the input folder to sequential numbers (1.jpg, 2.jpg, 3.jpg, etc.)
- **High-Quality Upscaling**: Uses waifu2x models with Real-ESRGAN fallback, and improved Sharp processing as final fallback
- **Print Conversion**: Converts upscaled images to 12x18-inch size at 300 DPI
- **TIFF Export**: Exports final images as TIFF files with lossless compression for best print quality
- **Resumable Processing**: Can resume from any index if the script fails mid-process

## Workflow

```
Original Image → Upscaled Image → 12x18 TIFF Image
(imagesTobeUpscaled) → (upscaledImages) → (Print12x18Images)
```

## Upscaling Methods

The script tries multiple upscaling methods in order of quality:

1. **waifu2x-ncnn-vulkan**: Real waifu2x models (art/photo styles, noise reduction)
2. **Real-ESRGAN**: High-quality upscaling model
3. **Sharp Fallback**: Improved image processing to approximate waifu2x results

## Installation

1. Install dependencies:
```bash
npm install
```

## Usage

1. Place your images in the `imagesTobeUpscaled` folder
2. Configure the script (optional):
   - Open `index.js`
   - Modify `START_INDEX` to resume from a specific image number
   - Modify `END_INDEX` to process only a range of images (or set to `null` for all)
   - Adjust `WAIFU2X_SETTINGS` for style, noise level, and scale

3. Run the script:
```bash
node index.js
```

## Configuration

Edit these variables in `index.js`:

```javascript
const START_INDEX = 1;      // Start processing from this image number
const END_INDEX = null;     // End at this number (null = process all)

const WAIFU2X_SETTINGS = {
  style: 'art',             // 'art' or 'photo'
  noise: 2,                 // Noise reduction level (0-3)
  scale: 2,                 // Upscale factor (2x)
};
```

## Output

- **upscaledImages/**: Contains upscaled versions of your images (2x scale with noise reduction)
- **Print12x18Images/**: Contains final 12x18-inch TIFF files ready for printing

## Technical Details

- **Print Dimensions**: 3600 x 5400 pixels at 300 DPI
- **Upscaling**: 2x scale using waifu2x/Real-ESRGAN/Sharp fallback
- **TIFF Settings**: 
  - Quality: 100%
  - Compression: LZW (lossless)
  - Resolution: 300 DPI
  - Color Space: RGB

## Supported Image Formats

Input: `.jpg`, `.jpeg`, `.png`, `.webp`, `.gif`, `.bmp`
Output: `.tiff`

## Error Handling

If the script fails during processing:
1. Check the console output to see which image number failed
2. Set `START_INDEX` to that number in `index.js`
3. Run the script again to resume from that point

## Notes

- Images are fitted to 12x18-inch print size while maintaining aspect ratio
- White padding is added if needed to fill the 12x18-inch canvas
- High-quality Lanczos3 resampling is used for resizing
- Processing time depends on image size and quantity
# image-upscale
