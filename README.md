# BENEATH-THE-RIPPLE
An interactive light-sensitive experience built with p5.js. Guide your boat through the abyssal waters using real-world light tracking, while balancing between movement and stealth.





—————————————————————————————

In this experience, the boundary between the physical and digital worlds is blurred:

The Guidance: Your real-world flashlight (or phone flash) acts as a lighthouse's beacon, pulling your boat through the water.

The Threat: The abyss is home to a "Fluid Shadow Monster." It is blind but hyper-sensitive to the ripples and light you create.

The Paradox: To move is to be seen. To survive, you must embrace the darkness.
—————————————————————————————

🕹️ Controls & Mechanics

This project uses Camera-based Light Tracking. No mouse or keyboard is required for gameplay.

Movement: Aim a bright light source (flashlight/phone) at your camera. The boat will accelerate toward the centroid of the light.

Stealth Mode: Cover or turn off your light. When the camera detects no light, the boat stops, and you enter Stealth Mode.

Abyss Absorption: While in Stealth Mode, you slowly charge your "Abyss Energy."

Objective: Fully charge your energy bar to Ascend without being devoured by the monster.


—————————————————————————————

🛠️ Technical Features


Real-time Centroid Tracking: Custom pixel-processing logic to identify and smooth the coordinates of the brightest light source.

Fluid Simulation: A 2D Laplacian wave equation implementation using Float32Array for high-performance water ripples.

State-Machine AI: The monster transitions between Wandering, Alert, and Hunting states based on the player's "Energy Footprint" in the water.

Dynamic Visuals: Procedural monster generation with perlin noise and real-time camera-to-grayscale texture mapping.



—————————————————————————————

🎨 Creative Statement


This work explores the tension between the desire for progress (movement/light) and the necessity of stagnation (silence/darkness). It challenges the player to consider the "cost of being seen" in an environment that is fundamentally hostile to presence.

Built with ❤️ and p5.js Art & Code by CrisOuyang


