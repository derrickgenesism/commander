import os
import zlib
import struct

def make_png(width, height, file_path):
    # Generates a modern gradient rounded badge with a lightning bolt
    # Raw RGBA buffer
    raw_data = bytearray()
    
    # Indigo/Violet gradient colors
    c1 = (79, 70, 229)    # #4f46e5
    c2 = (124, 58, 237)   # #7c3aed
    
    radius = width * 0.22
    cx, cy = width / 2.0, height / 2.0
    
    for y in range(height):
        raw_data.append(0) # filter byte none
        v = y / float(height - 1)
        # Background gradient
        br = int(c1[0] * (1 - v) + c2[0] * v)
        bg = int(c1[1] * (1 - v) + c2[1] * v)
        bb = int(c1[2] * (1 - v) + c2[2] * v)
        
        for x in range(width):
            # Check rounded rect boundary
            dx = max(abs(x - cx) - (cx - radius), 0)
            dy = max(abs(y - cy) - (cy - radius), 0)
            dist = (dx * dx + dy * dy) ** 0.5
            
            if dist > radius:
                # Outside rounded rect
                raw_data.extend((0, 0, 0, 0))
                continue
                
            # Lightning bolt coordinates normalized to width/height
            nx = (x - cx) / float(width)
            ny = (y - cy) / float(height)
            
            # Simple geometric lightning bolt test
            # Top half polygon and bottom half polygon
            is_bolt = False
            
            # Upper quad: (-0.05, -0.32) to (0.16, -0.32) to (0.02, -0.04) to (-0.18, -0.04)
            # Center connect: (-0.18, -0.04) to (0.08, -0.04)
            # Lower quad: (0.08, -0.04) to (-0.12, 0.32) to (-0.02, 0.04)
            # Let's do a crisp bolt shape:
            if -0.32 <= ny < -0.02:
                # Top segment
                t_ratio = (ny - (-0.32)) / 0.30
                left_edge = -0.06 - 0.10 * t_ratio
                right_edge = 0.16 - 0.12 * t_ratio
                if left_edge <= nx <= right_edge:
                    is_bolt = True
            elif -0.02 <= ny <= 0.32:
                # Bottom segment
                b_ratio = (ny - (-0.02)) / 0.34
                left_edge = -0.18 + 0.08 * b_ratio
                right_edge = 0.08 - 0.18 * b_ratio
                if left_edge <= nx <= right_edge:
                    is_bolt = True
            
            if is_bolt:
                raw_data.extend((255, 255, 255, 255))
            else:
                raw_data.extend((br, bg, bb, 255))
                
    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)

    ihdr = struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw_data), 9)
    
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', idat) + chunk(b'IEND', b'')
    
    os.makedirs(os.path.dirname(file_path), exist_ok=True)
    with open(file_path, 'wb') as f:
        f.write(png)

for size in [96, 192, 512]:
    p = os.path.join(r'c:\Users\mutya\Documents\apps\commander\public\icons', f'icon-{size}.png')
    make_png(size, size, p)
    print(f"Generated {p}")
