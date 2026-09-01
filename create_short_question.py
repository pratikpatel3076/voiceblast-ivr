#!/usr/bin/env python3
"""
Script to generate a short direct question audio for students
Duration: ~15 seconds max
File size: <10MB
"""

import pyttsx3
from pathlib import Path

def create_short_question_audio(output_file="StudentQuestion_Direct.mp3"):
    """
    Create a short, direct audio file asking students why they aren't coming to college
    
    Args:
        output_file: Path to save the audio file
    """
    try:
        # Short, direct script
        question_text = """
        Hello student. This is an important call from your college. 
        We've noticed that you haven't been attending classes regularly. 
        Can you please tell us - why aren't you coming to college? 
        Your presence in class is very important. 
        """
        
        print("=" * 60)
        print("🎙️  Creating Short Question Audio")
        print("=" * 60)
        print(f"\n📝 Script:\n{question_text.strip()}\n")
        
        # Initialize text-to-speech engine
        engine = pyttsx3.init()
        
        # Set faster rate to keep it short and reduce file size
        engine.setProperty('rate', 140)  # Slightly faster for brevity
        engine.setProperty('volume', 1.0)  # Full volume
        
        # Use first available voice
        voices = engine.getProperty('voices')
        if voices:
            engine.setProperty('voice', voices[0].id)
            print(f"🎤 Voice: {voices[0].name}")
        
        # Save to file
        print(f"🔄 Generating audio...")
        engine.save_to_file(question_text.strip(), output_file)
        engine.runAndWait()
        
        # Check file size
        if Path(output_file).exists():
            file_size_mb = Path(output_file).stat().st_size / (1024 * 1024)
            file_size_kb = Path(output_file).stat().st_size / 1024
            print(f"\n✅ Success!")
            print(f"📂 File: {output_file}")
            print(f"📊 Size: {file_size_kb:.2f} KB ({file_size_mb:.2f} MB)")
            
            if file_size_mb <= 10:
                print(f"✅ Within size limit (< 10MB)")
            else:
                print(f"⚠️  File exceeds 10MB limit!")
            
            print("\n" + "=" * 60)
            return True
        else:
            print(f"❌ Error: Output file was not created!")
            return False
            
    except Exception as e:
        print(f"❌ Error: {str(e)}")
        return False

if __name__ == "__main__":
    create_short_question_audio()
