const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

// Configuration
const START_INDEX = 1; // Change this to resume from a specific index
const END_INDEX = null; // Set to null to process all images, or specify an end index

const INPUT_FOLDER = './imagesTobeUpscaled';
const UPSCALED_FOLDER = './upscaledImages';
const PRINT_FOLDER = './Print12x18Images';

// Waifu2x settings for real model processing
const WAIFU2X_SETTINGS = {
  style: 'art',           // art or photo
  noise: 3,               // Noise reduction level (0-3) - increased for better quality
  scale: 2,               // Upscale factor (2x)
};

// Print dimensions in inches and pixels at 300 DPI
const PRINT_WIDTH_INCHES = 12;
const PRINT_HEIGHT_INCHES = 18;
const PRINT_DPI = 300;
const PRINT_WIDTH = PRINT_WIDTH_INCHES * PRINT_DPI;
const PRINT_HEIGHT = PRINT_HEIGHT_INCHES * PRINT_DPI;

// Ensure output directories exist
if (!fs.existsSync(UPSCALED_FOLDER)) {
  fs.mkdirSync(UPSCALED_FOLDER, { recursive: true });
}
if (!fs.existsSync(PRINT_FOLDER)) {
  fs.mkdirSync(PRINT_FOLDER, { recursive: true });
}

/**
 * Step 1: Rename all images in the input folder to 1.jpg, 2.jpg, 3.jpg, etc.
 */
async function renameImages() {
  console.log('Step 1: Renaming images...');
  
  const files = fs.readdirSync(INPUT_FOLDER)
    .filter(file => {
      const ext = path.extname(file).toLowerCase();
      return ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp'].includes(ext);
    })
    .sort();

  if (files.length === 0) {
    console.log('No images found in imagesTobeUpscaled folder.');
    return 0;
  }

  // Create a temporary mapping to avoid conflicts
  const tempFolder = path.join(INPUT_FOLDER, 'temp_rename');
  if (!fs.existsSync(tempFolder)) {
    fs.mkdirSync(tempFolder, { recursive: true });
  }

  // Move files to temp folder with new names
  files.forEach((file, index) => {
    const oldPath = path.join(INPUT_FOLDER, file);
    const ext = path.extname(file);
    const newName = `${index + 1}${ext}`;
    const tempPath = path.join(tempFolder, newName);
    fs.renameSync(oldPath, tempPath);
    console.log(`Renamed: ${file} -> ${newName}`);
  });

  // Move files back to original folder
  const renamedFiles = fs.readdirSync(tempFolder);
  renamedFiles.forEach(file => {
    const tempPath = path.join(tempFolder, file);
    const finalPath = path.join(INPUT_FOLDER, file);
    fs.renameSync(tempPath, finalPath);
  });

  // Remove temp folder
  fs.rmdirSync(tempFolder);

  console.log(`Successfully renamed ${files.length} images.\n`);
  return files.length;
}

/**
 * Try to use waifu2x-ncnn-vulkan binary directly (best quality)
 */
async function upscaleWithWaifu2xBinary(inputPath, outputPath, noiseLevel, scaleFactor, style) {
  const basename = path.basename(inputPath);
  
  // Check if waifu2x-ncnn-vulkan is available
  const binaryPaths = [
    './waifu2x-ncnn-vulkan',
    '/usr/local/bin/waifu2x-ncnn-vulkan',
    '/opt/homebrew/bin/waifu2x-ncnn-vulkan',
    'waifu2x-ncnn-vulkan'
  ];
  
  let binaryPath = null;
  for (const testPath of binaryPaths) {
    try {
      // Check if file exists first
      if (fs.existsSync(testPath)) {
        // waifu2x-ncnn-vulkan returns exit code 255 when showing help, which is normal
        // We just need to check if it runs without throwing a spawn error
        try {
          await execFileAsync(testPath, ['-h'], { timeout: 5000 });
        } catch (err) {
          // Exit code 255 is expected for -h flag, check if stdout has help text
          if (err.code === 255 && err.stdout && err.stdout.includes('Usage:')) {
            binaryPath = testPath;
            break;
          }
          // If it's a different error (like file not found), continue to next path
          continue;
        }
        binaryPath = testPath;
        break;
      }
    } catch (err) {
      // Try next path
      continue;
    }
  }
  
  if (!binaryPath) {
    return false;
  }
  
  console.log(`Using waifu2x-ncnn-vulkan binary: ${basename}`);
  
  try {
    const model = style === 'photo' ? 'models-cunet' : 'models-upconv_7_anime_style_art_rgb';
    const args = [
      '-i', inputPath,
      '-o', outputPath,
      '-n', noiseLevel.toString(),
      '-s', scaleFactor.toString(),
      '-m', model,
      '-f', 'png'  // Use PNG for maximum quality
    ];
    
    await execFileAsync(binaryPath, args, { maxBuffer: 50 * 1024 * 1024 });
    
    if (fs.existsSync(outputPath)) {
      console.log(`✓ Upscaled with waifu2x-ncnn-vulkan: ${basename}`);
      return true;
    }
    return false;
  } catch (error) {
    console.error(`✗ waifu2x-ncnn-vulkan failed:`, error.message);
    return false;
  }
}

/**
 * Advanced upscaling using multiple Sharp passes for better quality
 */
async function advancedSharpUpscale(inputPath, outputPath, noiseLevel, scaleFactor) {
  const basename = path.basename(inputPath);
  console.log(`Using advanced Sharp upscaling: ${basename}`);

  try {
    let image = sharp(inputPath);
    const metadata = await image.metadata();
    
    // Step 1: Pre-processing - Noise reduction
    if (noiseLevel > 0) {
      // Apply bilateral filter approximation for better noise reduction
      const blurAmount = Math.min(noiseLevel * 0.5, 2);
      image = image.blur(blurAmount);
    }
    
    // Step 2: Multi-step upscaling for better quality
    // Instead of scaling 2x at once, do it in smaller steps
    const steps = scaleFactor === 2 ? 2 : 1;
    const stepScale = Math.pow(scaleFactor, 1 / steps);
    
    let currentWidth = metadata.width;
    let currentHeight = metadata.height;
    
    for (let i = 0; i < steps; i++) {
      currentWidth = Math.round(currentWidth * stepScale);
      currentHeight = Math.round(currentHeight * stepScale);
      
      image = image.resize(currentWidth, currentHeight, {
        kernel: 'lanczos3',
        withoutEnlargement: false,
      });
      
      // Apply sharpening after each upscale step
      image = image.sharpen({
        sigma: 1.2,
        m1: 1.0,
        m2: 0.7,
        x1: 2,
        y2: 10,
        y3: 20
      });
    }
    
    // Step 3: Final enhancement
    image = image
      .modulate({
        brightness: 1.02,
        saturation: 1.08,
        hue: 0
      })
      .linear(1.05, -(128 * 0.05)); // Increase contrast slightly
    
    // Step 4: Save with maximum quality PNG
    await image.png({ 
      quality: 100, 
      compressionLevel: 6,
      palette: false  // Don't use palette, keep full color
    }).toFile(outputPath);
    
    console.log(`✓ Upscaled with advanced Sharp: ${basename}`);
    return true;
  } catch (error) {
    console.error(`✗ Error in advanced Sharp upscaling:`, error.message);
    return false;
  }
}

/**
 * Step 2: Upscale image using the best available method
 */
async function upscaleImage(inputPath, outputPath) {
  const style = WAIFU2X_SETTINGS.style === 'photo' ? 'photo' : 'art';
  const noiseLevel = Number.isInteger(WAIFU2X_SETTINGS.noise) ? WAIFU2X_SETTINGS.noise : 0;
  const scaleFactor = WAIFU2X_SETTINGS.scale || 2;
  const basename = path.basename(inputPath);

  console.log(`Upscaling: ${basename} [style=${style}, noise=${noiseLevel}, scale=${scaleFactor}x]`);

  // Convert output to PNG for better quality
  const pngOutputPath = outputPath.replace(/\.(jpg|jpeg)$/i, '.png');

  // Method 1: Try waifu2x-ncnn-vulkan binary (best quality)
  const binarySuccess = await upscaleWithWaifu2xBinary(inputPath, pngOutputPath, noiseLevel, scaleFactor, style);
  if (binarySuccess) {
    return true;
  }

  // Method 2: Use advanced Sharp upscaling
  console.log('waifu2x-ncnn-vulkan not available, using advanced Sharp upscaling...');
  return await advancedSharpUpscale(inputPath, pngOutputPath, noiseLevel, scaleFactor);
}

/**
 * Step 3: Convert to 12x18 inch print TIFF and export
 */
async function convertToPrintTiff(inputPath, outputPath) {
  console.log(`Converting to ${PRINT_WIDTH_INCHES}x${PRINT_HEIGHT_INCHES} inch TIFF: ${path.basename(inputPath)}...`);
  
  try {
    const image = sharp(inputPath);
    const metadata = await image.metadata();
    
    // Calculate dimensions to fit print size while maintaining aspect ratio
    const aspectRatio = metadata.width / metadata.height;
    const printAspectRatio = PRINT_WIDTH / PRINT_HEIGHT;
    
    let resizeWidth, resizeHeight;
    
    if (aspectRatio > printAspectRatio) {
      // Image is wider than print size - fit to width
      resizeWidth = PRINT_WIDTH;
      resizeHeight = Math.round(PRINT_WIDTH / aspectRatio);
    } else {
      // Image is taller than print size - fit to height
      resizeHeight = PRINT_HEIGHT;
      resizeWidth = Math.round(PRINT_HEIGHT * aspectRatio);
    }
    
    // Resize and convert to TIFF with high quality settings
    // Using 'cover' fit to fill the entire canvas and crop if needed
    await image
      .resize(PRINT_WIDTH, PRINT_HEIGHT, {
        kernel: 'lanczos3',  // High-quality resampling
        fit: 'cover',        // Cover entire area, crop if needed
        position: 'center',  // Center the image
      })
      .withMetadata({
        density: PRINT_DPI   // Set density in metadata
      })
      .tiff({
        quality: 100,        // Maximum quality
        compression: 'lzw',  // Lossless compression
        predictor: 'horizontal',
        xres: PRINT_DPI,     // 300 DPI horizontal
        yres: PRINT_DPI,     // 300 DPI vertical
        resolutionUnit: 'inch'
      })
      .toFile(outputPath);
    
    console.log(`✓ Converted to ${PRINT_WIDTH_INCHES}x${PRINT_HEIGHT_INCHES} TIFF: ${path.basename(outputPath)}`);
    return true;
  } catch (error) {
    console.error(`✗ Error converting ${path.basename(inputPath)} to ${PRINT_WIDTH_INCHES}x${PRINT_HEIGHT_INCHES} TIFF:`, error.message);
    return false;
  }
}

/**
 * Main processing function
 */
async function processImages() {
  console.log('='.repeat(60));
  console.log(`WAIFU2X AUTOMATION - IMAGE UPSCALING FOR ${PRINT_WIDTH_INCHES}x${PRINT_HEIGHT_INCHES} PRINTING`);
  console.log('='.repeat(60));
  console.log(`Start Index: ${START_INDEX}`);
  console.log(`End Index: ${END_INDEX || 'All'}`);
  console.log('='.repeat(60) + '\n');

  // Step 1: Rename images
  const totalImages = await renameImages();
  
  if (totalImages === 0) {
    console.log('No images to process. Exiting.');
    return;
  }

  // Get list of renamed images
  const images = fs.readdirSync(INPUT_FOLDER)
    .filter(file => {
      const ext = path.extname(file).toLowerCase();
      return ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp'].includes(ext);
    })
    .sort((a, b) => {
      const numA = parseInt(path.basename(a, path.extname(a)));
      const numB = parseInt(path.basename(b, path.extname(b)));
      return numA - numB;
    });

  // Filter images based on START_INDEX and END_INDEX
  const imagesToProcess = images.filter(file => {
    const num = parseInt(path.basename(file, path.extname(file)));
    const inRange = num >= START_INDEX && (END_INDEX === null || num <= END_INDEX);
    return inRange;
  });

  console.log(`Processing ${imagesToProcess.length} images (from index ${START_INDEX} to ${END_INDEX || 'end'})...\n`);

  let successCount = 0;
  let failCount = 0;

  // Process each image
  for (const imageFile of imagesToProcess) {
    const imageNum = path.basename(imageFile, path.extname(imageFile));
    const ext = path.extname(imageFile);
    
    console.log(`\n${'='.repeat(60)}`);
    console.log(`Processing Image #${imageNum}`);
    console.log('='.repeat(60));

    const inputPath = path.join(INPUT_FOLDER, imageFile);
    const upscaledPath = path.join(UPSCALED_FOLDER, `${imageNum}_upscaled.png`); // Always use PNG for quality
    const outputPath = path.join(PRINT_FOLDER, `${imageNum}_12x18.tiff`);

    try {
      // Step 2: Upscale with best available method
      const upscaleSuccess = await upscaleImage(inputPath, upscaledPath);
      
      if (!upscaleSuccess) {
        failCount++;
        console.log(`✗ Failed to process image #${imageNum}`);
        continue;
      }

      // Step 3: Convert to 12x18-inch TIFF
      const convertSuccess = await convertToPrintTiff(upscaledPath, outputPath);
      
      if (!convertSuccess) {
        failCount++;
        console.log(`✗ Failed to process image #${imageNum}`);
        continue;
      }

      successCount++;
      console.log(`✓ Successfully processed image #${imageNum}`);
      
    } catch (error) {
      failCount++;
      console.error(`✗ Error processing image #${imageNum}:`, error.message);
    }
  }

  // Summary
  console.log('\n' + '='.repeat(60));
  console.log('PROCESSING COMPLETE');
  console.log('='.repeat(60));
  console.log(`Total images processed: ${imagesToProcess.length}`);
  console.log(`Successful: ${successCount}`);
  console.log(`Failed: ${failCount}`);
  console.log('='.repeat(60));
  console.log(`\nUpscaled images saved in: ${UPSCALED_FOLDER}`);
  console.log(`${PRINT_WIDTH_INCHES}x${PRINT_HEIGHT_INCHES} TIFF files saved in: ${PRINT_FOLDER}`);
  console.log('\nNOTE: For best results, install waifu2x-ncnn-vulkan:');
  console.log('  Download from: https://github.com/nihui/waifu2x-ncnn-vulkan/releases');
  console.log('  Place the binary in this folder or /usr/local/bin/');
}

// Run the script
processImages().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
