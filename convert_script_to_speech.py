#!/usr/bin/env python3
"""
Script to convert StudentAttendanceScript.md into audio files
Requires: pyttsx3
Install: pip install pyttsx3
"""

import pyttsx3
import re
from pathlib import Path

def clean_markdown_text(text):
    """Remove markdown formatting from text"""
    # Remove markdown headers
    text = re.sub(r'#{1,6}\s+', '', text)
    
    # Remove bold formatting
    text = re.sub(r'\*\*(.+?)\*\*', r'\1', text)
    text = re.sub(r'__(.+?)__', r'\1', text)
    
    # Remove italic formatting
    text = re.sub(r'\*(.+?)\*', r'\1', text)
    text = re.sub(r'_(.+?)_', r'\1', text)
    
    # Remove links but keep the text
    text = re.sub(r'\[(.+?)\]\(.+?\)', r'\1', text)
    
    # Remove inline code formatting
    text = re.sub(r'`(.+?)`', r'\1', text)
    
    # Remove code blocks
    text = re.sub(r'```.*?```', '', text, flags=re.DOTALL)
    
    # Remove horizontal rules
    text = re.sub(r'---+', '', text)
    
    # Remove list markers but keep content
    text = re.sub(r'^[\s]*[-*+]\s+', '', text, flags=re.MULTILINE)
    text = re.sub(r'^\s*\d+\.\s+', '', text, flags=re.MULTILINE)
    
    # Remove extra whitespace
    text = re.sub(r'\n\n+', '\n\n', text)
    text = re.sub(r'\s+', ' ', text)
    
    return text.strip()

def convert_to_speech(input_file, output_file, rate=150, volume=0.9):
    """
    Convert markdown file to speech
    
    Args:
        input_file: Path to markdown file
        output_file: Path to save audio file (mp3)
        rate: Speech rate (default 150 words/min)
        volume: Volume level 0-1 (default 0.9)
    """
    try:
        # Read markdown file
        if not Path(input_file).exists():
            print(f"❌ Error: File '{input_file}' not found!")
            return False
        
        print(f"📄 Reading: {input_file}")
        with open(input_file, 'r', encoding='utf-8') as f:
            text = f.read()
        
        # Clean markdown formatting
        print("🧹 Cleaning markdown formatting...")
        clean_text = clean_markdown_text(text)
        
        # Initialize text-to-speech engine
        print("🔊 Initializing speech engine...")
        engine = pyttsx3.init()
        
        # Configure voice settings
        engine.setProperty('rate', rate)      # Speed
        engine.setProperty('volume', volume)   # Volume
        
        # Optional: List and set preferred voice
        voices = engine.getProperty('voices')
        if voices:
            # Use the first available voice (usually male)
            # Change index to 1 for female voice if available
            engine.setProperty('voice', voices[0].id)
            print(f"🎤 Using voice: {voices[0].name}")
        
        # Save to file
        print(f"🎙️  Converting text to speech...")
        engine.save_to_file(clean_text, output_file)
        engine.runAndWait()
        
        # Verify file was created
        if Path(output_file).exists():
            file_size = Path(output_file).stat().st_size / (1024 * 1024)  # Size in MB
            print(f"✅ Success! Audio saved: {output_file}")
            print(f"📊 File size: {file_size:.2f} MB")
            return True
        else:
            print(f"❌ Error: Output file was not created!")
            return False
            
    except Exception as e:
        print(f"❌ Error: {str(e)}")
        return False

def main():
    """Main function"""
    print("=" * 60)
    print("📝 Markdown to Speech Converter")
    print("=" * 60)
    
    # File paths
    input_file = "StudentAttendanceScript.md"
    output_file = "StudentAttendanceScript_Audio.mp3"
    
    # Convert
    success = convert_to_speech(
        input_file=input_file,
        output_file=output_file,
        rate=150,      # Adjust: slower (100-120), normal (150), faster (180+)
        volume=0.9     # Adjust: 0.0 to 1.0
    )
    
    if success:
        print("\n" + "=" * 60)
        print("🎉 Conversion Complete!")
        print("=" * 60)
        print(f"\n▶️  Play: {output_file}")
        print("\n💡 Tips:")
        print("   - Adjust 'rate' parameter for faster/slower speech")
        print("   - Adjust 'volume' parameter for louder/quieter audio")
        print("   - Use index 1 in voices list for female voice")
    
    return success

if __name__ == "__main__":
    main()
